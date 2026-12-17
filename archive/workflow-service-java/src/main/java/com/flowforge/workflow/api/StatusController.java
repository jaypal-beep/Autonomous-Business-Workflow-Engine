package com.flowforge.workflow.api;

import java.time.Duration;
import java.util.LinkedHashMap;
import java.util.Map;

import org.flowable.engine.RepositoryService;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.client.RestClient;

import com.flowforge.workflow.config.FlowForgeProperties;

/** Public, non-sensitive status of each component, used by the UI's system status panel. */
@RestController
@RequestMapping("/api/public")
public class StatusController {

    private final JdbcTemplate jdbc;
    private final RepositoryService repositoryService;
    private final RestClient aiClient;
    private final FlowForgeProperties props;

    public StatusController(JdbcTemplate jdbc, RepositoryService repositoryService, FlowForgeProperties props) {
        this.jdbc = jdbc;
        this.repositoryService = repositoryService;
        this.props = props;
        SimpleClientHttpRequestFactory rf = new SimpleClientHttpRequestFactory();
        rf.setConnectTimeout(Duration.ofSeconds(2));
        rf.setReadTimeout(Duration.ofSeconds(3));
        this.aiClient = RestClient.builder().baseUrl(props.aiServiceUrl()).requestFactory(rf).build();
    }

    @GetMapping("/status")
    public Map<String, Object> status() {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("service", "workflow-service");
        out.put("version", props.version());
        out.put("database", check(() -> jdbc.queryForObject("select 1", Integer.class)));
        out.put("workflowEngine", check(() -> repositoryService.createDeploymentQuery().count()));
        out.put("aiService", check(() -> aiClient.get().uri("/health").retrieve().toBodilessEntity()));
        return out;
    }

    private static String check(Runnable probe) {
        try {
            probe.run();
            return "UP";
        } catch (RuntimeException e) {
            return "DOWN";
        }
    }

    private static String check(java.util.function.Supplier<?> probe) {
        return check((Runnable) probe::get);
    }
}
