package com.flowforge.workflow.generate;

import java.time.Duration;
import java.util.List;

import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.flowforge.workflow.config.FlowForgeProperties;
import com.flowforge.workflow.pm.ProcessModel;

/** Calls the internal AI service. The AI only ever returns a Process Model, never BPMN. */
@Component
public class AiClient {

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record GenerateCall(String description, String language, List<String> roles,
                               @JsonProperty("current_model") ProcessModel currentModel) {
    }

    public record GenerateResult(ProcessModel model, String source, List<String> notes) {
    }

    private final RestClient client;

    public AiClient(FlowForgeProperties props) {
        SimpleClientHttpRequestFactory rf = new SimpleClientHttpRequestFactory();
        rf.setConnectTimeout(Duration.ofSeconds(3));
        rf.setReadTimeout(Duration.ofSeconds(90));
        this.client = RestClient.builder().baseUrl(props.aiServiceUrl()).requestFactory(rf).build();
    }

    public GenerateResult generate(String description, String language, List<String> roles) {
        return call(new GenerateCall(description, language, roles, null));
    }

    /** Chat refinement: the AI edits the current model and keeps step ids it does not change. */
    public GenerateResult refine(String message, String language, List<String> roles, ProcessModel current) {
        return call(new GenerateCall(message, language, roles, current));
    }

    private GenerateResult call(GenerateCall body) {
        return client.post().uri("/v1/generate").body(body).retrieve().body(GenerateResult.class);
    }
}
