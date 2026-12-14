import React from 'react';
import Admonition from '@theme/Admonition';

const AUTH_NONE = 'none';
const AUTH_OAUTH2 = 'oauth2';
const AUTH_TOKEN = 'token';
const AUTH_COMMON = [AUTH_NONE, AUTH_OAUTH2, AUTH_TOKEN];
const AUTH_WITH_KEYS = [AUTH_OAUTH2, AUTH_TOKEN];

const SEAWEEDFS_REST_CATALOG_URI_DESCRIPTION = (
  <>
    Endpoint of the SeaweedFS Iceberg REST catalog, which listens on port <code>8181</code> by
    default. Enter the base URL without a path.
    <br />
    <strong>Linux:</strong> use the machine&apos;s IP (e.g., <code>http://192.168.1.100:8181</code>)
    <br />
    <strong>macOS:</strong> use <code>http://host.docker.internal:8181</code>
  </>
);

const SEAWEEDFS_S3_ENDPOINT_DESCRIPTION = (
  <>
    Endpoint of the SeaweedFS S3 gateway, which listens on port <code>8333</code> by default. OLake
    Go writes the data and delete files here using path-style access.
    <br />
    <strong>Linux:</strong> use the machine&apos;s IP (e.g., <code>http://192.168.1.100:8333</code>)
    <br />
    <strong>macOS:</strong> use <code>http://host.docker.internal:8333</code>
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
      'Authentication method that OLake Go uses for REST catalog requests. Use `None` only when SeaweedFS runs without S3 credentials.',
  },
  {
    id: 'table-bucket',
    authTypes: AUTH_COMMON,
    parameter: 'SeaweedFS Table Bucket',
    required: true,
    sample: 's3://<TABLE_BUCKET>',
    description:
      'Table bucket that holds the Iceberg tables. In SeaweedFS, each table bucket is one Iceberg catalog. A standard S3 bucket does not work here.',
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
      'Bearer token sent in the Authorization header of every REST catalog request. Request it from the SeaweedFS token endpoint. The token expires after one hour.',
  },
  {
    id: 'rest-credential',
    authTypes: [AUTH_OAUTH2],
    parameter: 'REST Credential',
    required: true,
    sample: '<ACCESS_KEY>:<SECRET_KEY>',
    description:
      'SeaweedFS S3 access key and secret key, formatted as `access_key:secret_key`. SeaweedFS uses the access key as the OAuth2 client ID and the secret key as the client secret.',
  },
  {
    id: 'rest-auth-uri',
    authTypes: [AUTH_OAUTH2],
    parameter: 'REST Auth URI',
    required: true,
    sample: 'http://<SEAWEEDFS_HOST>:8181/v1/oauth/tokens',
    description:
      'OAuth2 token endpoint of the SeaweedFS catalog, which is the REST Catalog URI followed by `/v1/oauth/tokens`. OLake Go uses it with REST Credential to request an access token in every sync.',
  },
  {
    id: 'aws-access-key',
    authTypes: AUTH_WITH_KEYS,
    parameter: 'SeaweedFS Access Key',
    sample: 'XXX',
    description:
      'S3 access key configured in SeaweedFS. OLake Go uses it to sign the data file uploads to the S3 gateway. The form does not mark this field as required, but a sync fails without it.',
  },
  {
    id: 'aws-secret-key',
    authTypes: AUTH_WITH_KEYS,
    parameter: 'SeaweedFS Secret Key',
    sample: 'XXX',
    description:
      'S3 secret key that belongs to the SeaweedFS Access Key. The form does not mark this field as required, but a sync fails without it.',
  },
  {
    id: 'aws-access-key-none',
    authTypes: [AUTH_NONE],
    parameter: 'SeaweedFS Access Key',
    sample: 'any',
    description:
      'SeaweedFS accepts any value when it runs without S3 credentials. The form does not mark this field as required, but a sync fails when it is empty.',
  },
  {
    id: 'aws-secret-key-none',
    authTypes: [AUTH_NONE],
    parameter: 'SeaweedFS Secret Key',
    sample: 'any',
    description:
      'SeaweedFS accepts any value when it runs without S3 credentials. The form does not mark this field as required, but a sync fails when it is empty.',
  },
  {
    id: 'aws-region',
    authTypes: AUTH_COMMON,
    parameter: 'AWS Region',
    sample: 'us-east-1',
    description:
      'Region that OLake Go sends with S3 requests. SeaweedFS accepts any value. The form does not mark this field as required, but the connection test fails when it is empty.',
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
    id: 'rest-scope',
    authTypes: [AUTH_OAUTH2],
    parameter: 'REST Scope',
    sample: '',
    description: 'OAuth2 scope. Leave it empty for SeaweedFS.',
  },
  {
    id: 'enable-arrow-writes',
    authTypes: AUTH_COMMON,
    parameter: 'Enable Arrow Writes',
    sample: 'false/true',
    description:
      'Writes the data and delete files with the Apache Arrow based writer and registers them in Iceberg.',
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
        For the <strong>catalog name</strong> of a SeaweedFS destination, the OLake UI accepts only lowercase letters
        and underscores. Numbers, spaces and special characters are not supported.
      </Admonition>
    </>
  );
}
