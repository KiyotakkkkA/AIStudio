DROP INDEX secret_scope_idx;
ALTER TABLE secret DROP COLUMN scope;

-- Move native Ollama connections to the OpenAI-compatible endpoints.
UPDATE provider
SET base_url = CASE
    WHEN rtrim(base_url, '/') LIKE '%/v1' THEN rtrim(base_url, '/')
    WHEN rtrim(base_url, '/') LIKE '%/api' THEN substr(rtrim(base_url, '/'), 1, length(rtrim(base_url, '/')) - 4) || '/v1'
    ELSE rtrim(base_url, '/') || '/v1'
END
WHERE kind = 'ollama' AND adapter = 'openai-compatible' AND auth_mode = 'api';
