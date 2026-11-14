package nl.cosplayresources.infra.constructs;

import java.io.File;
import java.util.List;
import java.util.Map;
import software.amazon.awscdk.BundlingOptions;
import software.amazon.awscdk.BundlingOutput;
import software.amazon.awscdk.DockerImage;
import software.amazon.awscdk.DockerVolume;
import software.amazon.awscdk.services.lambda.Code;
import software.amazon.awscdk.services.s3.assets.AssetOptions;

/**
 * Lambda code for one module of the Quarkus backend, built by CDK during synth.
 *
 * <p>CDK fingerprints {@code backend/} (without {@code target/}) and only rebuilds when the source changed. The build
 * runs {@code mvnw package -pl <module> -am} on this machine when Java is installed, otherwise in the
 * {@code sam/build-java21} Docker image, and the module's {@code target/function.zip} becomes the Lambda package.
 * Tests are not run here; {@code just backend} does that.
 */
public final class BackendCode {
    private static final String BUILD_IMAGE = "public.ecr.aws/sam/build-java21:latest";

    private BackendCode() {
    }

    /**
     * @param backendDir path of {@code backend/}, relative to {@code infra/}
     * @param module     {@code api} or {@code functions}
     * @param prebuilt   use {@code <module>/target/function.zip} as-is (built beforehand, e.g. in CI)
     */
    public static Code forModule(String backendDir, String module, boolean prebuilt) {
        String zip = module + "/target/function.zip";
        if (prebuilt) return Code.fromAsset(backendDir + "/" + zip);

        List<String> maven = List.of("-B", "-q", "package", "-DskipTests", "-pl", module, "-am");
        String dockerBuild = "mkdir -p /tmp/src"
                + " && tar -C /asset-input --exclude='./*/target' -cf - . | tar -C /tmp/src -xf -"
                + " && cd /tmp/src && chmod +x mvnw && ./mvnw " + String.join(" ", maven)
                + " && cp " + zip + " /asset-output/";

        return Code.fromAsset(backendDir, AssetOptions.builder()
                .exclude(List.of("**/target", "**/target/**", ".idea", "**/*.iml"))
                .bundling(BundlingOptions.builder()
                        .image(DockerImage.fromRegistry(BUILD_IMAGE))
                        .user("root")
                        .command(List.of("bash", "-c", dockerBuild))
                        // Reuse the host's Maven cache so Docker builds do not download everything each time.
                        .volumes(List.of(DockerVolume.builder()
                                .hostPath(System.getProperty("user.home") + File.separator + ".m2")
                                .containerPath("/root/.m2")
                                .build()))
                        .local(new LocalCommandBundling(new File(backendDir),
                                prepend(System.getProperty("os.name", "").toLowerCase().startsWith("windows")
                                        ? "mvnw.cmd" : "./mvnw", maven),
                                Map.of(), List.of("java", "-version"), zip, false))
                        .outputType(BundlingOutput.ARCHIVED)
                        .build())
                .build());
    }

    private static List<String> prepend(String head, List<String> tail) {
        return java.util.stream.Stream.concat(java.util.stream.Stream.of(head), tail.stream()).toList();
    }
}
