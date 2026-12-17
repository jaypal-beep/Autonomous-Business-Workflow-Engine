package com.flowforge.workflow;

import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.context.properties.ConfigurationPropertiesScan;

@SpringBootApplication
@ConfigurationPropertiesScan
public class FlowForgeWorkflowApplication {
    public static void main(String[] args) {
        SpringApplication.run(FlowForgeWorkflowApplication.class, args);
    }
}
