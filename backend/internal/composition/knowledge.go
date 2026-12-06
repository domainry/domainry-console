package composition

import (
	"context"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strconv"
	"strings"

	knowledgebase "github.com/domainry/domainry-connectors/providers/knowledge_base/http_api"
	knowledgesdk "github.com/domainry/domainry-knowledge-sdk"
	knowledgecontract "github.com/domainry/domainry-knowledge-sdk/contract"
	knowledgemodule "github.com/domainry/domainry-knowledge/module"
)

const knowledgeDatasourceKey = "primary"

func knowledgeOptions(runtimeID, tenantID string) (knowledgecontract.Options, error) {
	storage, err := knowledgeDocumentStorage()
	if err != nil {
		return knowledgecontract.Options{}, err
	}
	options := knowledgecontract.Options{
		DocumentStorage:  storage,
		DocumentSecurity: knowledgemodule.BuiltinDocumentSecurityScanner(),
	}

	providerConfig := knowledgemodule.KnowledgeConfigFromEnvironment()
	if !providerConfig.Configured() {
		return options, nil
	}
	providerConfig.RuntimeID = runtimeID
	if strings.TrimSpace(providerConfig.WorkspaceID) == "" {
		providerConfig.WorkspaceID = tenantID
	}
	provider, err := knowledgemodule.NewKnowledge(providerConfig, knowledgebase.New)
	if err != nil {
		return knowledgecontract.Options{}, fmt.Errorf("configure Knowledge provider: %w", err)
	}
	if provider == nil {
		return knowledgecontract.Options{}, errors.New("configured Knowledge provider is unavailable")
	}
	options.Knowledge = provider
	if provider.KnowledgeDocumentManagementReady() != nil {
		return options, nil
	}
	catalog, err := knowledgemodule.NewSingleDatasourceCatalog(
		runtimeID,
		tenantID,
		knowledgeDatasourceKey,
		"企业知识检索",
		"由 domainry-knowledge 管理的企业文档索引与检索 Provider",
		provider,
	)
	if err != nil {
		return knowledgecontract.Options{}, fmt.Errorf("configure Knowledge datasource catalog: %w", err)
	}
	options.KnowledgeDatasources = catalog
	return options, nil
}

func knowledgeDocumentStorage() (knowledgesdk.KnowledgeDocumentStorage, error) {
	driver := strings.ToLower(strings.TrimSpace(os.Getenv("KNOWLEDGE_FILE_STORAGE_DRIVER")))
	if driver == "" {
		driver = "local"
	}
	if strings.EqualFold(strings.TrimSpace(os.Getenv("APP_ENV")), "production") && driver != "s3" {
		return nil, errors.New("KNOWLEDGE_FILE_STORAGE_DRIVER=s3 is required in production")
	}
	switch driver {
	case "local":
		root := strings.TrimSpace(os.Getenv("KNOWLEDGE_STORAGE_PATH"))
		if root == "" {
			root = filepath.Join("data", "knowledge-storage")
		}
		absolute, err := filepath.Abs(root)
		if err != nil {
			return nil, fmt.Errorf("resolve Knowledge storage path: %w", err)
		}
		storage, err := knowledgemodule.NewDocumentFiles(filepath.Join(absolute, "documents"))
		if err != nil {
			return nil, fmt.Errorf("open Knowledge document storage: %w", err)
		}
		return storage, nil
	case "s3":
		forcePathStyle, err := optionalEnvironmentBool("KNOWLEDGE_S3_FORCE_PATH_STYLE")
		if err != nil {
			return nil, err
		}
		storage, err := knowledgemodule.NewDocumentS3(context.Background(), knowledgemodule.DocumentS3Config{
			Region:         strings.TrimSpace(os.Getenv("KNOWLEDGE_S3_REGION")),
			Bucket:         strings.TrimSpace(os.Getenv("KNOWLEDGE_S3_BUCKET")),
			Prefix:         strings.TrimSpace(os.Getenv("KNOWLEDGE_S3_PREFIX")),
			Endpoint:       strings.TrimSpace(os.Getenv("KNOWLEDGE_S3_ENDPOINT")),
			ForcePathStyle: forcePathStyle,
		})
		if err != nil {
			return nil, fmt.Errorf("open Knowledge S3 storage: %w", err)
		}
		return storage, nil
	default:
		return nil, errors.New("KNOWLEDGE_FILE_STORAGE_DRIVER must be local or s3")
	}
}

func optionalEnvironmentBool(name string) (bool, error) {
	raw := strings.TrimSpace(os.Getenv(name))
	if raw == "" {
		return false, nil
	}
	value, err := strconv.ParseBool(raw)
	if err != nil {
		return false, fmt.Errorf("%s must be a boolean: %w", name, err)
	}
	return value, nil
}
