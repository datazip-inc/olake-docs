import React from 'react';

const AUTH_NONE = 'none';
const AUTH_OAUTH2 = 'oauth2';
const AUTH_TOKEN = 'token';
const AUTH_COMMON = [AUTH_NONE, AUTH_OAUTH2, AUTH_TOKEN];
const AUTH_WITH_KEYS = [AUTH_OAUTH2, AUTH_TOKEN];

const SEAWEEDFS_REST_CATALOG_URL_DESCRIPTION = (
  <>
    Specifies the endpoint URL for the SeaweedFS Iceberg REST catalog.
    <br />
    <strong>Linux:</strong> Use machine&apos;s IP (e.g., <code>http://192.168.1.100:8181</code>)
    <br />
    <strong>macOS:</strong> Use <code>http://host.docker.internal:8181</code>
  </>
);

const SEAWEEDFS_S3_ENDPOINT_DESCRIPTION = (
  <>
    Endpoint for the SeaweedFS S3 gateway.
    <br />
    <strong>Linux:</strong> Use machine&apos;s IP (e.g., <code>http://192.168.1.100:8333</code>)
    <br />
    <strong>macOS:</strong> Use <code>http://host.docker.internal:8333</code>
  </>
);

const FIELDS = [
  {
    id: 'catalog-type',
    authTypes: AUTH_COMMON,
    parameter: 'catalog_type',
    required: true,
    sample: 'seaweedfs',
    description: 'Defines the catalog type used by the writer.',
  },
  {
    id: 'rest-catalog-url',
    authTypes: AUTH_COMMON,
    parameter: 'rest_catalog_url',
    required: true,
    sample: 'http://<SEAWEEDFS_HOST>:8181',
    description: SEAWEEDFS_REST_CATALOG_URL_DESCRIPTION,
  },
  {
    id: 'iceberg-s3-path',
    authTypes: AUTH_COMMON,
    parameter: 'iceberg_s3_path',
    required: true,
    sample: 's3://<TABLE_BUCKET>',
    description: 'Table bucket used as the Iceberg warehouse.',
  },
  {
    id: 'rest-auth-type',
    authTypes: AUTH_COMMON,
    parameter: 'rest_auth_type',
    required: true,
    getDynamicSample: (authType) => authType || 'none',
    description:
      'Authentication method OLake Go uses for REST catalog requests. Set to match your catalog\'s authentication requirement.',
  },
  {
    id: 's3-endpoint',
    authTypes: AUTH_COMMON,
    parameter: 's3_endpoint',
    required: true,
    sample: 'http://<SEAWEEDFS_HOST>:8333',
    description: SEAWEEDFS_S3_ENDPOINT_DESCRIPTION,
  },
  {
    id: 'token',
    authTypes: [AUTH_TOKEN],
    parameter: 'token',
    required: true,
    sample: 'abc...xyz',
    description:
      'Specifies the Bearer token sent in the Authorization header for authenticating with the REST catalog service.',
  },
  {
    id: 'credential',
    authTypes: [AUTH_OAUTH2],
    parameter: 'credential',
    required: true,
    sample: '<ACCESS_KEY>:<SECRET_KEY>',
    description: 'SeaweedFS S3 access key and secret key, formatted as `access_key:secret_key`.',
  },
  {
    id: 'oauth2-uri',
    authTypes: [AUTH_OAUTH2],
    parameter: 'oauth2_uri',
    required: true,
    sample: 'http://<SEAWEEDFS_HOST>:8181/v1/oauth/tokens',
    description:
      'URL of the SeaweedFS OAuth2 token endpoint: `rest_catalog_url` followed by `/v1/oauth/tokens`.',
  },
  {
    id: 'aws-access-key',
    authTypes: AUTH_WITH_KEYS,
    parameter: 'aws_access_key',
    required: true,
    sample: 'XXX',
    description: 'S3 access key configured in SeaweedFS.',
  },
  {
    id: 'aws-secret-key',
    authTypes: AUTH_WITH_KEYS,
    parameter: 'aws_secret_key',
    required: true,
    sample: 'XXX',
    description: 'S3 secret key configured in SeaweedFS.',
  },
  {
    id: 'aws-access-key-none',
    authTypes: [AUTH_NONE],
    parameter: 'aws_access_key',
    required: true,
    sample: 'XXX',
    description: 'Enter any value. SeaweedFS accepts any key when it runs without S3 credentials.',
  },
  {
    id: 'aws-secret-key-none',
    authTypes: [AUTH_NONE],
    parameter: 'aws_secret_key',
    required: true,
    sample: 'XXX',
    description: 'Enter any value. SeaweedFS accepts any key when it runs without S3 credentials.',
  },
  {
    id: 'aws-region',
    authTypes: AUTH_COMMON,
    parameter: 'aws_region',
    sample: 'us-east-1',
    description:
      'Region OLake Go uses to sign S3 requests to the SeaweedFS gateway. Any value works by default. If the gateway is started with `-s3.region`, use that region. The connection check fails if it is not set.',
  },
  {
    id: 'catalog-name',
    authTypes: AUTH_COMMON,
    parameter: 'catalog_name',
    sample: 'olake_iceberg',
    description:
      'Name of the Iceberg catalog OLake Go registers tables under. Defaults to `olake_iceberg` if left empty.',
  },
  {
    id: 'arrow-writes',
    authTypes: AUTH_COMMON,
    parameter: 'arrow_writes',
    sample: 'false/true',
    description:
      'Writes data and delete files using Apache Arrow based writer and registers them in Iceberg.',
  },
];

function getVisibleFields(authType) {
  if (!authType) {
    return FIELDS;
  }

  return FIELDS.filter((field) => field.authTypes.includes(authType));
}

function renderParameter(parameter, required) {
  return (
    <>
      <strong>{parameter}</strong>
      {required ? (
        <>
          <br />
          <code>required</code>
        </>
      ) : null}
    </>
  );
}

function renderDescription(description) {
  if (typeof description !== 'string') {
    return description;
  }

  const parts = description.split(/(`[^`]+`)/g);

  return parts.map((part, index) => {
    if (part.startsWith('`') && part.endsWith('`')) {
      return <code key={index}>{part.slice(1, -1)}</code>;
    }

    return part;
  });
}

export default function SeaweedFSIcebergWriterCLIConfigDetails({ authType }) {
  const visibleFields = getVisibleFields(authType);

  return (
    <>
      <h4>SeaweedFS Configuration Parameters:</h4>

      <table>
        <thead>
          <tr>
            <th>Parameter</th>
            <th>Sample Value</th>
            <th>Description</th>
          </tr>
        </thead>
        <tbody>
          {visibleFields.map((field) => (
            <tr key={field.id}>
              <td>{renderParameter(field.parameter, field.required)}</td>
              <td>
                <code>{field.getDynamicSample ? field.getDynamicSample(authType) : field.sample}</code>
              </td>
              <td>{renderDescription(field.description)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
