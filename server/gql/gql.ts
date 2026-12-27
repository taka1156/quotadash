/* eslint-disable */
import * as types from './graphql';



/**
 * Map of all GraphQL operations in the project.
 *
 * This map has several performance disadvantages:
 * 1. It is not tree-shakeable, so it will include all operations in the project.
 * 2. It is not minifiable, so the string of a GraphQL query will be multiple times inside the bundle.
 * 3. It does not support dead code elimination, so it will add unused operations.
 *
 * Therefore it is highly recommended to use the babel or swc plugin for production.
 * Learn more about it here: https://the-guild.dev/graphql/codegen/plugins/presets/preset-client#reducing-bundle-size
 */
type Documents = {
    "\n    query WorkersUsage($accountTag: string!, $start: Time!, $end: Time!) {\n      viewer {\n        accounts(filter: { accountTag: $accountTag }) {\n          rows: workersInvocationsAdaptive(\n            limit: 10000\n            filter: { datetime_geq: $start, datetime_lt: $end }\n          ) {\n            sum {\n              requests\n            }\n          }\n        }\n      }\n    }\n  ": typeof types.WorkersUsageDocument,
    "\n    query AiUsage($accountTag: string!, $start: Time!, $end: Time!) {\n      viewer {\n        accounts(filter: { accountTag: $accountTag }) {\n          rows: aiInferenceAdaptiveGroups(\n            limit: 10000\n            filter: { datetime_geq: $start, datetime_lt: $end }\n          ) {\n            sum {\n              totalNeurons\n            }\n          }\n        }\n      }\n    }\n  ": typeof types.AiUsageDocument,
    "\n    query D1Usage($accountTag: string!, $today: Date!) {\n      viewer {\n        accounts(filter: { accountTag: $accountTag }) {\n          rows: d1AnalyticsAdaptiveGroups(\n            limit: 10000\n            filter: { date_geq: $today, date_leq: $today }\n          ) {\n            sum {\n              rowsRead\n              rowsWritten\n            }\n          }\n        }\n      }\n    }\n  ": typeof types.D1UsageDocument,
    "\n    query KvUsage($accountTag: string!, $today: Date!) {\n      viewer {\n        accounts(filter: { accountTag: $accountTag }) {\n          rows: kvOperationsAdaptiveGroups(\n            limit: 10000\n            filter: { date_geq: $today, date_leq: $today }\n          ) {\n            sum {\n              requests\n            }\n            dimensions {\n              actionType\n            }\n          }\n        }\n      }\n    }\n  ": typeof types.KvUsageDocument,
    "\n    query R2OperationsUsage($accountTag: string!, $start: Time!, $end: Time!) {\n      viewer {\n        accounts(filter: { accountTag: $accountTag }) {\n          rows: r2OperationsAdaptiveGroups(\n            limit: 10000\n            filter: { datetime_geq: $start, datetime_lt: $end }\n          ) {\n            sum {\n              requests\n            }\n            dimensions {\n              actionType\n            }\n          }\n        }\n      }\n    }\n  ": typeof types.R2OperationsUsageDocument,
    "\n    query R2StorageUsage($accountTag: string!, $start: Time!, $end: Time!) {\n      viewer {\n        accounts(filter: { accountTag: $accountTag }) {\n          rows: r2StorageAdaptiveGroups(\n            limit: 10000\n            filter: { datetime_geq: $start, datetime_lt: $end }\n            orderBy: [datetime_DESC]\n          ) {\n            max {\n              payloadSize\n              metadataSize\n            }\n            dimensions {\n              datetime\n              bucketName\n            }\n          }\n        }\n      }\n    }\n  ": typeof types.R2StorageUsageDocument,
    "\n    query KvStorageUsage($accountTag: string!, $from: Date!, $to: Date!) {\n      viewer {\n        accounts(filter: { accountTag: $accountTag }) {\n          rows: kvStorageAdaptiveGroups(\n            limit: 10000\n            filter: { date_geq: $from, date_leq: $to }\n          ) {\n            max {\n              byteCount\n            }\n            dimensions {\n              date\n              namespaceId\n            }\n          }\n        }\n      }\n    }\n  ": typeof types.KvStorageUsageDocument,
    "\n    query D1StorageUsage($accountTag: string!, $from: Date!, $to: Date!) {\n      viewer {\n        accounts(filter: { accountTag: $accountTag }) {\n          rows: d1StorageAdaptiveGroups(\n            limit: 10000\n            filter: { date_geq: $from, date_leq: $to }\n          ) {\n            max {\n              databaseSizeBytes\n            }\n            dimensions {\n              date\n              databaseId\n            }\n          }\n        }\n      }\n    }\n  ": typeof types.D1StorageUsageDocument,
};
const documents: Documents = {
    "\n    query WorkersUsage($accountTag: string!, $start: Time!, $end: Time!) {\n      viewer {\n        accounts(filter: { accountTag: $accountTag }) {\n          rows: workersInvocationsAdaptive(\n            limit: 10000\n            filter: { datetime_geq: $start, datetime_lt: $end }\n          ) {\n            sum {\n              requests\n            }\n          }\n        }\n      }\n    }\n  ": types.WorkersUsageDocument,
    "\n    query AiUsage($accountTag: string!, $start: Time!, $end: Time!) {\n      viewer {\n        accounts(filter: { accountTag: $accountTag }) {\n          rows: aiInferenceAdaptiveGroups(\n            limit: 10000\n            filter: { datetime_geq: $start, datetime_lt: $end }\n          ) {\n            sum {\n              totalNeurons\n            }\n          }\n        }\n      }\n    }\n  ": types.AiUsageDocument,
    "\n    query D1Usage($accountTag: string!, $today: Date!) {\n      viewer {\n        accounts(filter: { accountTag: $accountTag }) {\n          rows: d1AnalyticsAdaptiveGroups(\n            limit: 10000\n            filter: { date_geq: $today, date_leq: $today }\n          ) {\n            sum {\n              rowsRead\n              rowsWritten\n            }\n          }\n        }\n      }\n    }\n  ": types.D1UsageDocument,
    "\n    query KvUsage($accountTag: string!, $today: Date!) {\n      viewer {\n        accounts(filter: { accountTag: $accountTag }) {\n          rows: kvOperationsAdaptiveGroups(\n            limit: 10000\n            filter: { date_geq: $today, date_leq: $today }\n          ) {\n            sum {\n              requests\n            }\n            dimensions {\n              actionType\n            }\n          }\n        }\n      }\n    }\n  ": types.KvUsageDocument,
    "\n    query R2OperationsUsage($accountTag: string!, $start: Time!, $end: Time!) {\n      viewer {\n        accounts(filter: { accountTag: $accountTag }) {\n          rows: r2OperationsAdaptiveGroups(\n            limit: 10000\n            filter: { datetime_geq: $start, datetime_lt: $end }\n          ) {\n            sum {\n              requests\n            }\n            dimensions {\n              actionType\n            }\n          }\n        }\n      }\n    }\n  ": types.R2OperationsUsageDocument,
    "\n    query R2StorageUsage($accountTag: string!, $start: Time!, $end: Time!) {\n      viewer {\n        accounts(filter: { accountTag: $accountTag }) {\n          rows: r2StorageAdaptiveGroups(\n            limit: 10000\n            filter: { datetime_geq: $start, datetime_lt: $end }\n            orderBy: [datetime_DESC]\n          ) {\n            max {\n              payloadSize\n              metadataSize\n            }\n            dimensions {\n              datetime\n              bucketName\n            }\n          }\n        }\n      }\n    }\n  ": types.R2StorageUsageDocument,
    "\n    query KvStorageUsage($accountTag: string!, $from: Date!, $to: Date!) {\n      viewer {\n        accounts(filter: { accountTag: $accountTag }) {\n          rows: kvStorageAdaptiveGroups(\n            limit: 10000\n            filter: { date_geq: $from, date_leq: $to }\n          ) {\n            max {\n              byteCount\n            }\n            dimensions {\n              date\n              namespaceId\n            }\n          }\n        }\n      }\n    }\n  ": types.KvStorageUsageDocument,
    "\n    query D1StorageUsage($accountTag: string!, $from: Date!, $to: Date!) {\n      viewer {\n        accounts(filter: { accountTag: $accountTag }) {\n          rows: d1StorageAdaptiveGroups(\n            limit: 10000\n            filter: { date_geq: $from, date_leq: $to }\n          ) {\n            max {\n              databaseSizeBytes\n            }\n            dimensions {\n              date\n              databaseId\n            }\n          }\n        }\n      }\n    }\n  ": types.D1StorageUsageDocument,
};

/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n    query WorkersUsage($accountTag: string!, $start: Time!, $end: Time!) {\n      viewer {\n        accounts(filter: { accountTag: $accountTag }) {\n          rows: workersInvocationsAdaptive(\n            limit: 10000\n            filter: { datetime_geq: $start, datetime_lt: $end }\n          ) {\n            sum {\n              requests\n            }\n          }\n        }\n      }\n    }\n  "): typeof import('./graphql').WorkersUsageDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n    query AiUsage($accountTag: string!, $start: Time!, $end: Time!) {\n      viewer {\n        accounts(filter: { accountTag: $accountTag }) {\n          rows: aiInferenceAdaptiveGroups(\n            limit: 10000\n            filter: { datetime_geq: $start, datetime_lt: $end }\n          ) {\n            sum {\n              totalNeurons\n            }\n          }\n        }\n      }\n    }\n  "): typeof import('./graphql').AiUsageDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n    query D1Usage($accountTag: string!, $today: Date!) {\n      viewer {\n        accounts(filter: { accountTag: $accountTag }) {\n          rows: d1AnalyticsAdaptiveGroups(\n            limit: 10000\n            filter: { date_geq: $today, date_leq: $today }\n          ) {\n            sum {\n              rowsRead\n              rowsWritten\n            }\n          }\n        }\n      }\n    }\n  "): typeof import('./graphql').D1UsageDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n    query KvUsage($accountTag: string!, $today: Date!) {\n      viewer {\n        accounts(filter: { accountTag: $accountTag }) {\n          rows: kvOperationsAdaptiveGroups(\n            limit: 10000\n            filter: { date_geq: $today, date_leq: $today }\n          ) {\n            sum {\n              requests\n            }\n            dimensions {\n              actionType\n            }\n          }\n        }\n      }\n    }\n  "): typeof import('./graphql').KvUsageDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n    query R2OperationsUsage($accountTag: string!, $start: Time!, $end: Time!) {\n      viewer {\n        accounts(filter: { accountTag: $accountTag }) {\n          rows: r2OperationsAdaptiveGroups(\n            limit: 10000\n            filter: { datetime_geq: $start, datetime_lt: $end }\n          ) {\n            sum {\n              requests\n            }\n            dimensions {\n              actionType\n            }\n          }\n        }\n      }\n    }\n  "): typeof import('./graphql').R2OperationsUsageDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n    query R2StorageUsage($accountTag: string!, $start: Time!, $end: Time!) {\n      viewer {\n        accounts(filter: { accountTag: $accountTag }) {\n          rows: r2StorageAdaptiveGroups(\n            limit: 10000\n            filter: { datetime_geq: $start, datetime_lt: $end }\n            orderBy: [datetime_DESC]\n          ) {\n            max {\n              payloadSize\n              metadataSize\n            }\n            dimensions {\n              datetime\n              bucketName\n            }\n          }\n        }\n      }\n    }\n  "): typeof import('./graphql').R2StorageUsageDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n    query KvStorageUsage($accountTag: string!, $from: Date!, $to: Date!) {\n      viewer {\n        accounts(filter: { accountTag: $accountTag }) {\n          rows: kvStorageAdaptiveGroups(\n            limit: 10000\n            filter: { date_geq: $from, date_leq: $to }\n          ) {\n            max {\n              byteCount\n            }\n            dimensions {\n              date\n              namespaceId\n            }\n          }\n        }\n      }\n    }\n  "): typeof import('./graphql').KvStorageUsageDocument;
/**
 * The graphql function is used to parse GraphQL queries into a document that can be used by GraphQL clients.
 */
export function graphql(source: "\n    query D1StorageUsage($accountTag: string!, $from: Date!, $to: Date!) {\n      viewer {\n        accounts(filter: { accountTag: $accountTag }) {\n          rows: d1StorageAdaptiveGroups(\n            limit: 10000\n            filter: { date_geq: $from, date_leq: $to }\n          ) {\n            max {\n              databaseSizeBytes\n            }\n            dimensions {\n              date\n              databaseId\n            }\n          }\n        }\n      }\n    }\n  "): typeof import('./graphql').D1StorageUsageDocument;


export function graphql(source: string) {
  return (documents as any)[source] ?? {};
}
