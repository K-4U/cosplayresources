package nl.cosplayresources.infra;

import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.File;
import java.io.IOException;

/** Reads the JSON inputs of the app (route table, seed files). Paths are relative to {@code infra/}. */
public final class JsonFiles {
    private static final ObjectMapper JSON = new ObjectMapper();

    private JsonFiles() {
    }

    public static JsonNode read(String path) {
        try {
            return JSON.readTree(new File(path));
        } catch (IOException e) {
            throw new IllegalStateException("Cannot read " + path + " (run cdk from the infra/ directory)", e);
        }
    }
}
