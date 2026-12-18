import React from 'react';
import Admonition from '@theme/Admonition';

const AUTH_NONE = 'none';
const AUTH_OAUTH2 = 'oauth2';
const AUTH_TOKEN = 'token';
const AUTH_COMMON = [AUTH_NONE, AUTH_OAUTH2, AUTH_TOKEN];
const AUTH_WITH_KEYS = [AUTH_OAUTH2, AUTH_TOKEN];

const SEAWEEDFS_REST_CATALOG_URI_DESCRIPTION = (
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
    id: 'rest-catalog-uri',
    authTypes: AUTH_COMMON,
    parameter: 'REST Catalog URI',
    required: true,
    sample: 'http://<SEAWEEDFS_HOST>:8181',
    description: SEAWEEDFS_REST_CATALOG_URI_DESCRIPTION,
  },
  {
    id: 'authentication-type',
    authTypes: AUTH_COMMON,
    parameter: 'Authentication Type',
    required: true,
    getDynamicSample: (authType) => ({ none: 'None', oauth2: 'OAuth2', token: 'Token' }[authType] || 'None'),
    description:
      'Authentication method OLake Go uses for REST catalog requests. Set to match your catalog\'s authentication requirement.',
  },
  {
    id: 'table-bucket',
    authTypes: AUTH_COMMON,
    parameter: 'SeaweedFS Table Bucket',
    required: true,
    sample: 's3://<TABLE_BUCKET>',
    description: 'Table bucket used as the Iceberg warehouse.',
  },
  {
    id: 's3-endpoint',
    authTypes: AUTH_COMMON,
    parameter: 'SeaweedFS S3 Endpoint',
    required: true,
    sample: 'http://<SEAWEEDFS_HOST>:8333',
    description: SEAWEEDFS_S3_ENDPOINT_DESCRIPTION,
  },
  {
    id: 'token',
    authTypes: [AUTH_TOKEN],
    parameter: 'REST Token',
    required: true,
    sample: 'abc...xyz',
    description:
      'Specifies the Bearer token sent in the Authorization header for authenticating with the REST catalog service.',
  },
  {
    id: 'rest-credential',
    authTypes: [AUTH_OAUTH2],
    parameter: 'REST Credential',
    required: true,
    sample: '<ACCESS_KEY>:<SECRET_KEY>',
    description: 'SeaweedFS S3 access key and secret key, formatted as `access_key:secret_key`.',
  },
  {
    id: 'rest-auth-uri',
    authTypes: [AUTH_OAUTH2],
    parameter: 'REST Auth URI',
    required: true,
    sample: 'http://<SEAWEEDFS_HOST>:8181/v1/oauth/tokens',
    description:
      'URL of the SeaweedFS OAuth2 token endpoint: the REST Catalog URI followed by `/v1/oauth/tokens`.',
  },
  {
    id: 'rest-scope',
    authTypes: [AUTH_OAUTH2],
    parameter: 'REST Scope',
    sample: '',
    description: 'OAuth2 access scopes. Not needed for SeaweedFS.',
  },
  {
    id: 'aws-access-key',
    authTypes: AUTH_WITH_KEYS,
    parameter: 'SeaweedFS Access Key',
    required: true,
    sample: 'XXX',
    description: 'S3 access key configured in SeaweedFS.',
  },
  {
    id: 'aws-secret-key',
    authTypes: AUTH_WITH_KEYS,
    parameter: 'SeaweedFS Secret Key',
    required: true,
    sample: 'XXX',
    description: 'S3 secret key configured in SeaweedFS.',
  },
  {
    id: 'aws-access-key-none',
    authTypes: [AUTH_NONE],
    parameter: 'SeaweedFS Access Key',
    required: true,
    sample: 'XXX',
    description: 'Enter any value. SeaweedFS accepts any key when it runs without S3 credentials.',
  },
  {
    id: 'aws-secret-key-none',
    authTypes: [AUTH_NONE],
    parameter: 'SeaweedFS Secret Key',
    required: true,
    sample: 'XXX',
    description: 'Enter any value. SeaweedFS accepts any key when it runs without S3 credentials.',
  },
  {
    id: 'aws-region',
    authTypes: AUTH_COMMON,
    parameter: 'AWS Region',
    sample: 'us-east-1',
    description:
      'Region OLake Go uses to sign S3 requests to the SeaweedFS gateway. Any value works by default. If the gateway is started with `-s3.region`, use that region. The connection test fails if this field is empty.',
  },
  {
    id: 'catalog-name',
    authTypes: AUTH_COMMON,
    parameter: 'Catalog Name',
    sample: 'olake_iceberg',
    description:
      'Name of the Iceberg catalog OLake Go registers tables under. Defaults to `olake_iceberg` if left empty.',
  },
  {
    id: 'enable-arrow-writes',
    authTypes: AUTH_COMMON,
    parameter: 'Enable Arrow Writes',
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

export default function SeaweedFSIcebergWriterUIConfigDetails({ authType }) {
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
                {field.sample === '' ? null : (
                  <code>{field.getDynamicSample ? field.getDynamicSample(authType) : field.sample}</code>
                )}
              </td>
              <td>{renderDescription(field.description)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <Admonition type="note" title="Catalog Name for SeaweedFS">
        For the <strong>catalog name</strong>, the OLake UI accepts only lowercase letters and underscores.
      </Admonition>
    </>
  );
}
