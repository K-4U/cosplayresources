package nl.cosplayresources.backend.screenshot;

import java.awt.Graphics2D;
import java.awt.image.BufferedImage;
import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.TimeUnit;
import javax.imageio.IIOImage;
import javax.imageio.ImageIO;
import javax.imageio.ImageWriteParam;
import javax.imageio.ImageWriter;
import javax.imageio.stream.MemoryCacheImageOutputStream;
import org.apache.commons.compress.archivers.tar.TarArchiveEntry;
import org.apache.commons.compress.archivers.tar.TarArchiveInputStream;
import org.brotli.dec.BrotliInputStream;

/**
 * Drives the headless Chromium shipped in the {@code @sparticuz/chromium} Lambda layer (the same layer zip the
 * Node function used) through its command line: {@code --headless --screenshot}.
 *
 * <p>The layer stores Brotli-compressed files under {@code /opt/nodejs/node_modules/@sparticuz/chromium/bin}; the
 * JavaScript wrapper normally inflates them to {@code /tmp}. This class does the same inflation in Java.
 *
 * <p><b>Not verified against a real Lambda.</b> Differences from the puppeteer version: page-load waiting uses
 * Chromium's {@code --virtual-time-budget} instead of {@code networkidle2}, and the PNG Chromium writes is
 * re-encoded to JPEG (quality 0.8) here.
 */
public final class ChromiumBrowser implements StoreScreenshots.Browser {
    private static final String USER_AGENT =
            "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/133 Safari/537.36";

    private final Path layerBin;
    private final Path workDir;
    private Path executable;

    public ChromiumBrowser() {
        this(Path.of(envOr("CHROMIUM_LAYER_BIN", "/opt/nodejs/node_modules/@sparticuz/chromium/bin")),
                Path.of(System.getProperty("java.io.tmpdir")));
    }

    public ChromiumBrowser(Path layerBin, Path workDir) {
        this.layerBin = layerBin;
        this.workDir = workDir;
    }

    @Override
    public byte[] capture(String url) throws Exception {
        Path chromium = inflate();
        Path output = Files.createTempFile(workDir, "shot", ".png");
        try {
            List<String> command = new ArrayList<>(List.of(chromium.toString(),
                    "--headless", "--no-sandbox", "--single-process", "--no-zygote", "--disable-gpu",
                    "--disable-dev-shm-usage", "--disable-setuid-sandbox", "--hide-scrollbars",
                    "--use-gl=angle", "--use-angle=swiftshader", "--in-process-gpu",
                    "--window-size=1920,1080", "--user-agent=" + USER_AGENT,
                    "--virtual-time-budget=15000", "--timeout=30000",
                    "--user-data-dir=" + workDir.resolve("chromium-profile"),
                    "--screenshot=" + output, url));
            ProcessBuilder builder = new ProcessBuilder(command).redirectErrorStream(true);
            builder.redirectOutput(ProcessBuilder.Redirect.DISCARD);
            builder.environment().put("HOME", workDir.toString());
            builder.environment().put("FONTCONFIG_PATH", workDir.resolve("fonts").toString());
            builder.environment().merge("LD_LIBRARY_PATH", workDir.resolve("al2023/lib").toString(),
                    (existing, added) -> added + ":" + existing);
            Process process = builder.start();
            if (!process.waitFor(60, TimeUnit.SECONDS)) {
                process.destroyForcibly();
                throw new IllegalStateException("Chromium timed out for " + url);
            }
            if (Files.size(output) == 0) {
                throw new IllegalStateException("Chromium produced no screenshot (exit " + process.exitValue() + ")");
            }
            return toJpeg(Files.readAllBytes(output));
        } finally {
            Files.deleteIfExists(output);
        }
    }

    /** Inflates the layer once per execution environment; later calls reuse the files in /tmp. */
    private synchronized Path inflate() throws Exception {
        if (executable != null && Files.isExecutable(executable)) return executable;
        Path target = workDir.resolve("chromium");
        if (!Files.exists(target)) {
            try (InputStream in = brotli(layerBin.resolve("chromium.br"))) {
                Files.copy(in, target, StandardCopyOption.REPLACE_EXISTING);
            }
            target.toFile().setExecutable(true);
            for (String archive : List.of("al2023.tar.br", "fonts.tar.br", "swiftshader.tar.br")) {
                Path source = layerBin.resolve(archive);
                if (Files.exists(source)) untar(source);
            }
        }
        executable = target;
        return target;
    }

    private void untar(Path archive) throws Exception {
        try (TarArchiveInputStream tar = new TarArchiveInputStream(brotli(archive))) {
            TarArchiveEntry entry;
            while ((entry = tar.getNextEntry()) != null) {
                Path destination = workDir.resolve(entry.getName()).normalize();
                if (!destination.startsWith(workDir)) throw new IllegalStateException("Bad tar entry " + entry.getName());
                if (entry.isDirectory()) {
                    Files.createDirectories(destination);
                } else {
                    Files.createDirectories(destination.getParent());
                    Files.copy(tar, destination, StandardCopyOption.REPLACE_EXISTING);
                    if ((entry.getMode() & 0100) != 0) destination.toFile().setExecutable(true);
                }
            }
        }
    }

    private static InputStream brotli(Path file) throws Exception {
        return new BrotliInputStream(new BufferedInputStream(Files.newInputStream(file)));
    }

    static byte[] toJpeg(byte[] png) throws Exception {
        BufferedImage source = ImageIO.read(new java.io.ByteArrayInputStream(png));
        if (source == null) throw new IllegalStateException("Chromium output is not an image");
        BufferedImage rgb = new BufferedImage(source.getWidth(), source.getHeight(), BufferedImage.TYPE_INT_RGB);
        Graphics2D graphics = rgb.createGraphics();
        graphics.drawImage(source, 0, 0, java.awt.Color.WHITE, null);
        graphics.dispose();

        ImageWriter writer = ImageIO.getImageWritersByFormatName("jpeg").next();
        ImageWriteParam param = writer.getDefaultWriteParam();
        param.setCompressionMode(ImageWriteParam.MODE_EXPLICIT);
        param.setCompressionQuality(0.8f);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        try (MemoryCacheImageOutputStream stream = new MemoryCacheImageOutputStream(out)) {
            writer.setOutput(stream);
            writer.write(null, new IIOImage(rgb, null, null), param);
        } finally {
            writer.dispose();
        }
        return out.toByteArray();
    }

    private static String envOr(String name, String fallback) {
        String value = System.getenv(name);
        return value == null || value.isBlank() ? fallback : value;
    }
}
