import React from 'react';
import Admonition from '@theme/Admonition';

const AUTH_NONE = 'none';
const AUTH_OAUTH2 = 'oauth2';
const AUTH_TOKEN = 'token';
const AUTH_COMMON = [AUTH_NONE, AUTH_OAUTH2, AUTH_TOKEN];
const AUTH_WITH_KEYS = [AUTH_OAUTH2, AUTH_TOKEN];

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
    description:
      'Endpoint of the SeaweedFS Iceberg REST catalog, which listens on port `8181` by default. Enter the base URL without a path.',
  },
  {
    id: 'iceberg-s3-path',
    authTypes: AUTH_COMMON,
    parameter: 'iceberg_s3_path',
    required: true,
    sample: 's3://<TABLE_BUCKET>',
    description:
      'Table bucket that holds the Iceberg tables. In SeaweedFS, each table bucket is one Iceberg catalog. A standard S3 bucket does not work here.',
  },
  {
    id: 'rest-auth-type',
    authTypes: AUTH_COMMON,
    parameter: 'rest_auth_type',
    required: true,
    getDynamicSample: (authType) => authType || 'none',
    description:
      'Authentication method that OLake Go uses for REST catalog requests. Use `none` only when SeaweedFS runs without S3 credentials.',
  },
  {
    id: 's3-endpoint',
    authTypes: AUTH_COMMON,
    parameter: 's3_endpoint',
    required: true,
    sample: 'http://<SEAWEEDFS_HOST>:8333',
    description:
      'Endpoint of the SeaweedFS S3 gateway, which listens on port `8333` by default. OLake Go writes the data and delete files here using path-style access.',
  },
  {
    id: 'token',
    authTypes: [AUTH_TOKEN],
    parameter: 'token',
    required: true,
    sample: 'abc...xyz',
    description:
      'Bearer token sent in the Authorization header of every REST catalog request. Request it from the SeaweedFS token endpoint. The token expires after one hour.',
  },
  {
    id: 'credential',
    authTypes: [AUTH_OAUTH2],
    parameter: 'credential',
    required: true,
    sample: '<ACCESS_KEY>:<SECRET_KEY>',
    description:
      'SeaweedFS S3 access key and secret key, formatted as `access_key:secret_key`. SeaweedFS uses the access key as the OAuth2 client ID and the secret key as the client secret.',
  },
  {
    id: 'oauth2-uri',
    authTypes: [AUTH_OAUTH2],
    parameter: 'oauth2_uri',
    required: true,
    sample: 'http://<SEAWEEDFS_HOST>:8181/v1/oauth/tokens',
    description:
      'OAuth2 token endpoint of the SeaweedFS catalog, which is `rest_catalog_url` followed by `/v1/oauth/tokens`. OLake Go uses it with `credential` to request an access token in every sync.',
  },
  {
    id: 'aws-access-key',
    authTypes: AUTH_WITH_KEYS,
    parameter: 'aws_access_key',
    required: true,
    sample: 'XXX',
    description:
      'S3 access key configured in SeaweedFS. OLake Go uses it to sign the data file uploads to the S3 gateway.',
  },
  {
    id: 'aws-secret-key',
    authTypes: AUTH_WITH_KEYS,
    parameter: 'aws_secret_key',
    required: true,
    sample: 'XXX',
    description: 'S3 secret key that belongs to `aws_access_key`.',
  },
  {
    id: 'aws-access-key-none',
    authTypes: [AUTH_NONE],
    parameter: 'aws_access_key',
    required: true,
    sample: 'any',
    description:
      'SeaweedFS accepts any value when it runs without S3 credentials, but a sync fails when the key is missing.',
  },
  {
    id: 'aws-secret-key-none',
    authTypes: [AUTH_NONE],
    parameter: 'aws_secret_key',
    required: true,
    sample: 'any',
    description:
      'SeaweedFS accepts any value when it runs without S3 credentials, but a sync fails when the key is missing.',
  },
  {
    id: 'aws-region',
    authTypes: AUTH_COMMON,
    parameter: 'aws_region',
    required: true,
    sample: 'us-east-1',
    description:
      'Region that OLake Go sends with S3 requests. SeaweedFS accepts any value, but the destination check fails when the key is missing.',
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

      <Admonition type="note" title="Catalog Name for SeaweedFS">
        Keep the <strong>catalog name</strong> to lowercase letters and underscores. The SeaweedFS form in the OLake UI
        accepts only these characters, so the same name then works in both the CLI and the UI.
      </Admonition>
    </>
  );
}
