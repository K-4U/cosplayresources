package nl.cosplayresources.infra.constructs;

import java.io.File;
import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.TimeUnit;
import java.util.stream.Stream;
import software.amazon.awscdk.BundlingOptions;
import software.amazon.awscdk.ILocalBundling;

/**
 * Bundles an asset by running a build command on this machine instead of in Docker, then copying its output into
 * the asset directory. If the required tool is not installed, {@link #tryBundle} returns false and CDK falls back
 * to the Docker image in the {@link BundlingOptions}. A failing build fails the synth.
 */
final class LocalCommandBundling implements ILocalBundling {
    private static final boolean WINDOWS = System.getProperty("os.name", "").toLowerCase().startsWith("windows");

    private final File workDir;
    private final List<String> command;
    private final Map<String, String> environment;
    private final List<String> toolCheck;
    private final Path output;
    private final boolean outputIsDirectory;

    /**
     * @param workDir     directory to run the command in
     * @param command     the build command (script names like {@code npm} or {@code mvnw} are resolved per OS)
     * @param environment extra environment variables for the command
     * @param toolCheck   a command that only succeeds when the toolchain is installed, e.g. {@code java -version}
     * @param output      file or directory (relative to {@code workDir}) the build produces
     */
    LocalCommandBundling(File workDir, List<String> command, Map<String, String> environment, List<String> toolCheck,
            String output, boolean outputIsDirectory) {
        this.workDir = workDir.getAbsoluteFile();
        this.command = command;
        this.environment = environment;
        this.toolCheck = toolCheck;
        this.output = this.workDir.toPath().resolve(output);
        this.outputIsDirectory = outputIsDirectory;
    }

    @Override
    public Boolean tryBundle(String outputDir, BundlingOptions options) {
        if (!succeeds(toolCheck, false)) return false;
        if (!succeeds(command, true)) {
            throw new IllegalStateException("Local build failed in " + workDir + ": " + String.join(" ", command));
        }
        try {
            Path target = Path.of(outputDir);
            if (outputIsDirectory) copyTree(output, target);
            else Files.copy(output, target.resolve(output.getFileName()), StandardCopyOption.REPLACE_EXISTING);
        } catch (IOException e) {
            throw new UncheckedIOException("Cannot copy build output " + output, e);
        }
        return true;
    }

    private boolean succeeds(List<String> cmd, boolean showOutput) {
        List<String> full = new ArrayList<>();
        // npm and mvnw are scripts on Windows (npm.cmd, mvnw.cmd) and need cmd /c.
        if (WINDOWS) full.addAll(List.of("cmd", "/c"));
        // A script in the working directory (mvnw.cmd) is passed as an absolute path: Windows may be configured
        // not to search the current directory (NoDefaultCurrentDirectoryInExePath).
        File local = new File(workDir, cmd.get(0));
        full.add(local.isFile() ? local.getAbsolutePath() : cmd.get(0));
        full.addAll(cmd.subList(1, cmd.size()));
        ProcessBuilder builder = new ProcessBuilder(full).directory(workDir);
        builder.environment().putAll(environment);
        if (showOutput) {
            // stdout of the CDK app is the CLI's channel; send build logs to stderr.
            builder.redirectOutput(ProcessBuilder.Redirect.to(new File(WINDOWS ? "NUL" : "/dev/null")))
                    .redirectError(ProcessBuilder.Redirect.INHERIT);
        } else {
            builder.redirectErrorStream(true).redirectOutput(ProcessBuilder.Redirect.DISCARD);
        }
        try {
            Process process = builder.start();
            if (!process.waitFor(30, TimeUnit.MINUTES)) {
                process.destroyForcibly();
                return false;
            }
            return process.exitValue() == 0;
        } catch (IOException e) {
            return false;
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
            return false;
        }
    }

    private static void copyTree(Path source, Path target) throws IOException {
        try (Stream<Path> paths = Files.walk(source)) {
            for (Path path : (Iterable<Path>) paths::iterator) {
                Path destination = target.resolve(source.relativize(path).toString());
                if (Files.isDirectory(path)) Files.createDirectories(destination);
                else Files.copy(path, destination, StandardCopyOption.REPLACE_EXISTING);
            }
        }
    }
}
