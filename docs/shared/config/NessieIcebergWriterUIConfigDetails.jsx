import React from 'react';
import Admonition from '@theme/Admonition';
import {
  AwsAccessKeyDescription,
  AwsSecretKeyDescription,
} from './awsCredentialDescriptions.jsx';

const AUTH_NONE = 'none';
const AUTH_OAUTH2 = 'oauth2';
const AUTH_TOKEN = 'token';
const AUTH_COMMON = [AUTH_NONE, AUTH_OAUTH2, AUTH_TOKEN];

const NESSIE_REST_CATALOG_URI_DESCRIPTION = (
  <>
    Specifies the endpoint URL for the Nessie REST catalog service.
    <br />
    <strong>Linux:</strong> Use machine&apos;s IP (e.g.,{' '}
    <code>http://192.168.1.100:19120/iceberg/</code>)
    <br />
    <strong>macOS:</strong> Use <code>http://host.docker.internal:19120/iceberg/</code>
  </>
);

const NESSIE_S3_ENDPOINT_DESCRIPTION = (
  <>
    Endpoint for the MinIO or S3-compatible service. If using AWS S3 then leave empty.
    <br />
    <strong>Linux:</strong> Use machine&apos;s IP (e.g., <code>http://192.168.1.100:9000/</code>)
    <br />
    <strong>macOS:</strong> Use <code>http://host.docker.internal:9000/</code>
  </>
);

const FIELDS = [
  {
    id: 'rest-catalog-uri',
    authTypes: AUTH_COMMON,
    parameter: 'REST Catalog URI',
    required: true,
    sample: 'http://<YOUR_MACHINE_IP>:19120/iceberg/',
    description: NESSIE_REST_CATALOG_URI_DESCRIPTION,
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
    id: 's3-path',
    authTypes: AUTH_COMMON,
    parameter: 'S3 Path',
    required: true,
    sample: 's3://<BUCKET_NAME>',
    description: 'S3 bucket path where Iceberg table data and metadata files will be stored.',
  },
  {
    id: 'aws-region',
    authTypes: AUTH_COMMON,
    parameter: 'AWS Region',
    required: true,
    sample: 'ap-south-1',
    description:
      'Specifies the AWS region associated with the S3 bucket where the data is stored.',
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
    id: 'rest-auth-uri',
    authTypes: [AUTH_OAUTH2],
    parameter: 'REST Auth URI',
    required: true,
    sample: 'https://auth.server.com/oauth/token',
    description:
      'URL of the REST catalog\u2019s OAuth2 token endpoint. OLake Go uses this with REST Credential to request an access token during OAuth2 client-credentials authentication.',
  },
  {
    id: 'rest-credential',
    authTypes: [AUTH_OAUTH2],
    parameter: 'REST Credential',
    required: true,
    sample: '<client_id>:<client_secret>',
    description:
      'Specifies the client ID and secret for OAuth2, formatted as `client_id:client_secret`. Used with REST Auth URI when OLake Go requests an access token from the catalog\u2019s auth service.',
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
    id: 's3-endpoint',
    authTypes: AUTH_COMMON,
    parameter: 'S3 Endpoint',
    sample: 'http://<YOUR_MACHINE_IP>:9000/',
    description: NESSIE_S3_ENDPOINT_DESCRIPTION,
  },
  {
    id: 'aws-access-key',
    authTypes: AUTH_COMMON,
    parameter: 'AWS Access Key',
    sample: 'XXX',
    description: <AwsAccessKeyDescription />,
  },
  {
    id: 'aws-secret-key',
    authTypes: AUTH_COMMON,
    parameter: 'AWS Secret Key',
    sample: 'XXX',
    description: <AwsSecretKeyDescription />,
  },
  {
    id: 'enable-arrow-writes',
    authTypes: AUTH_COMMON,
    parameter: 'Enable Arrow Writes',
    sample: 'false/true',
    description:
      'Writes data and delete files using Apache Arrow based writer and registers them in Iceberg.',
  },
  {
    id: 'write-properties',
    authTypes: AUTH_COMMON,
    parameter: 'Write Properties',
    sample: 'write.parquet.compression-codec : zstd',
    description: (
      <>
        Iceberg write properties for every table this destination writes, as key and value pairs. Does not work if{' '}
        <strong>Enable Arrow Writes</strong> is on. See{' '}
        <a href="/docs/writers/iceberg/write-properties">Write Properties</a>.
      </>
    ),
  },
  {
    id: 'rest-scope',
    authTypes: [AUTH_OAUTH2],
    parameter: 'REST Scope',
    sample: 'PRINCIPAL_ROLE:ALL',
    description:
      'Required for OAuth2 client-credentials authentication along with REST Auth URI and REST Credential. Tells the OAuth2 server what level of access to grant, space-separated if requesting more than one. Values are catalog-specific.',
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

export default function NessieIcebergWriterUIConfigDetails({ authType }) {
  const visibleFields = getVisibleFields(authType);

  return (
    <>
      <h4>Nessie Configuration Parameters:</h4>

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

      <Admonition type="note" title="Catalog Name Supported for v0.3.5 and above">
        For the <strong>catalog name</strong>, OLake Go only supports lowercase letters, numbers (<strong>v0.12.1 and above</strong>) and
        underscores. Spaces and special characters are not supported.
      </Admonition>
    </>
  );
}
