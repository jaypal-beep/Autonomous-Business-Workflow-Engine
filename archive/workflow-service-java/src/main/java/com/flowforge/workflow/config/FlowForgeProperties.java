package com.flowforge.workflow.config;

import org.springframework.boot.context.properties.ConfigurationProperties;

/** Application settings, bound from the "ff" prefix. */
@ConfigurationProperties(prefix = "ff")
public record FlowForgeProperties(String aiServiceUrl, String version) {
}
