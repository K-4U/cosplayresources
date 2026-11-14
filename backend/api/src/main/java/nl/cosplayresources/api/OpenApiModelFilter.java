package nl.cosplayresources.api;

import java.util.ArrayList;
import java.util.List;
import nl.cosplayresources.backend.model.FieldType;
import nl.cosplayresources.backend.model.ModelDef;
import nl.cosplayresources.backend.model.Models;
import org.eclipse.microprofile.openapi.OASFactory;
import org.eclipse.microprofile.openapi.OASFilter;
import org.eclipse.microprofile.openapi.models.OpenAPI;
import org.eclipse.microprofile.openapi.models.Operation;
import org.eclipse.microprofile.openapi.models.PathItem;
import org.eclipse.microprofile.openapi.models.media.Schema;
import org.eclipse.microprofile.openapi.models.media.Schema.SchemaType;
import org.eclipse.microprofile.openapi.models.parameters.Parameter;

/**
 * Adds the model CRUD routes and schemas to the OpenAPI document. They are served by the generic
 * {@link ModelResource}, so they are described here from the same {@link Models} registry instead of annotations.
 * The frontend's TypeScript types are generated from the resulting document.
 */
public class OpenApiModelFilter implements OASFilter {
    private static final String JSON = "application/json";

    @Override
    public void filterOpenAPI(OpenAPI openAPI) {
        if (openAPI.getComponents() == null) openAPI.setComponents(OASFactory.createComponents());
        if (openAPI.getPaths() == null) openAPI.setPaths(OASFactory.createPaths());

        for (ModelDef def : Models.ALL) {
            String name = def.name();
            openAPI.getComponents().addSchema(name, modelSchema(def, false));
            openAPI.getComponents().addSchema(name + "Input", modelSchema(def, true));
            openAPI.getComponents().addSchema(name + "List", OASFactory.createSchema()
                    .addType(SchemaType.OBJECT)
                    .required(List.of("items"))
                    .addProperty("items", OASFactory.createSchema().addType(SchemaType.ARRAY).items(ref(name)))
                    .addProperty("nextToken", nullable(SchemaType.STRING)));

            String collection = "/api/" + def.path();
            String item = collection + "/{" + def.keyField() + "}";
            Parameter key = OASFactory.createParameter().name(def.keyField()).in(Parameter.In.PATH).required(true)
                    .schema(OASFactory.createSchema().addType(SchemaType.STRING));

            openAPI.getPaths().addPathItem(collection, OASFactory.createPathItem()
                    .GET(operation("list" + name, name + "List")
                            .addParameter(query("filter", "JSON filter object, e.g. {\"published\":{\"eq\":true}}"))
                            .addParameter(OASFactory.createParameter().name("limit").in(Parameter.In.QUERY)
                                    .schema(OASFactory.createSchema().addType(SchemaType.INTEGER)))
                            .addParameter(query("nextToken", "Token from the previous page"))
                            .addParameter(query("sortDirection", "ASC or DESC by createdAt")))
                    .POST(withBody(operation("create" + name, name), name + "Input")));

            PathItem itemPath = OASFactory.createPathItem()
                    .GET(operation("get" + name, name))
                    .PATCH(withBody(operation("update" + name, name), name + "Input"))
                    .DELETE(operation("delete" + name, name));
            itemPath.addParameter(key);
            openAPI.getPaths().addPathItem(item, itemPath);
        }
    }

    private static Schema modelSchema(ModelDef def, boolean input) {
        Schema schema = OASFactory.createSchema().addType(SchemaType.OBJECT);
        List<String> required = new ArrayList<>();
        def.fields().forEach((field, type) -> {
            boolean isKey = field.equals(def.keyField());
            boolean mandatory = isKey || def.required().contains(field);
            schema.addProperty(field, fieldSchema(type, !mandatory));
            // Output always carries every field (null when unset); input only needs what the model requires.
            if (!input || (def.required().contains(field)) || (isKey && !field.equals("id"))) required.add(field);
        });
        if (!input) {
            schema.addProperty(ModelDef.CREATED_AT, OASFactory.createSchema().addType(SchemaType.STRING));
            schema.addProperty(ModelDef.UPDATED_AT, OASFactory.createSchema().addType(SchemaType.STRING));
            required.add(ModelDef.CREATED_AT);
            required.add(ModelDef.UPDATED_AT);
        }
        return schema.required(required);
    }

    private static Schema fieldSchema(FieldType type, boolean nullable) {
        Schema schema = OASFactory.createSchema();
        switch (type) {
            case STRING -> schema.addType(SchemaType.STRING);
            case INT -> schema.addType(SchemaType.INTEGER);
            case BOOL -> schema.addType(SchemaType.BOOLEAN);
            case STRING_LIST -> schema.addType(SchemaType.ARRAY)
                    .items(OASFactory.createSchema().addType(SchemaType.STRING));
            case JSON -> {
                // any JSON value
            }
        }
        if (nullable && type != FieldType.JSON) schema.addType(SchemaType.NULL);
        return schema;
    }

    private static Schema nullable(SchemaType type) {
        return OASFactory.createSchema().addType(type).addType(SchemaType.NULL);
    }

    private static Schema ref(String name) {
        return OASFactory.createSchema().ref("#/components/schemas/" + name);
    }

    private static Parameter query(String name, String description) {
        return OASFactory.createParameter().name(name).in(Parameter.In.QUERY).description(description)
                .schema(OASFactory.createSchema().addType(SchemaType.STRING));
    }

    private static Operation operation(String operationId, String responseSchema) {
        return OASFactory.createOperation().operationId(operationId).addTag("models")
                .responses(OASFactory.createAPIResponses().addAPIResponse("200", OASFactory.createAPIResponse()
                        .description("OK")
                        .content(OASFactory.createContent().addMediaType(JSON,
                                OASFactory.createMediaType().schema(ref(responseSchema))))));
    }

    private static Operation withBody(Operation operation, String schema) {
        return operation.requestBody(OASFactory.createRequestBody().required(true)
                .content(OASFactory.createContent().addMediaType(JSON,
                        OASFactory.createMediaType().schema(ref(schema)))));
    }
}
