/* eslint-disable */
import { DocumentTypeDecoration } from '@graphql-typed-document-node/core';
/** Internal type. DO NOT USE DIRECTLY. */
type Exact<T extends { [key: string]: unknown }> = { [K in keyof T]: T[K] };
/** Internal type. DO NOT USE DIRECTLY. */
export type Incremental<T> = T | { [P in keyof T]?: P extends ' $fragmentName' | '__typename' ? T[P] : never };
export type WorkersUsageQueryVariables = Exact<{
  accountTag: string;
  start: string;
  end: string;
}>;


export type WorkersUsageQuery = { viewer: { accounts: Array<{ rows: Array<{ sum: { requests: number } | null }> }> } | null };

export type AiUsageQueryVariables = Exact<{
  accountTag: string;
  start: string;
  end: string;
}>;


export type AiUsageQuery = { viewer: { accounts: Array<{ rows: Array<{ sum: { totalNeurons: number } | null }> }> } | null };

export type D1UsageQueryVariables = Exact<{
  accountTag: string;
  today: string;
}>;


export type D1UsageQuery = { viewer: { accounts: Array<{ rows: Array<{ sum: { rowsRead: number, rowsWritten: number } | null }> }> } | null };

export type KvUsageQueryVariables = Exact<{
  accountTag: string;
  today: string;
}>;


export type KvUsageQuery = { viewer: { accounts: Array<{ rows: Array<{ sum: { requests: number } | null, dimensions: { actionType: string } | null }> }> } | null };

export type R2OperationsUsageQueryVariables = Exact<{
  accountTag: string;
  start: string;
  end: string;
}>;


export type R2OperationsUsageQuery = { viewer: { accounts: Array<{ rows: Array<{ sum: { requests: number } | null, dimensions: { actionType: string } | null }> }> } | null };

export type R2StorageUsageQueryVariables = Exact<{
  accountTag: string;
  start: string;
  end: string;
}>;


export type R2StorageUsageQuery = { viewer: { accounts: Array<{ rows: Array<{ max: { payloadSize: number, metadataSize: number } | null, dimensions: { datetime: string, bucketName: string } | null }> }> } | null };

export type KvStorageUsageQueryVariables = Exact<{
  accountTag: string;
  from: string;
  to: string;
}>;


export type KvStorageUsageQuery = { viewer: { accounts: Array<{ rows: Array<{ max: { byteCount: number } | null, dimensions: { date: string, namespaceId: string } | null }> }> } | null };

export type D1StorageUsageQueryVariables = Exact<{
  accountTag: string;
  from: string;
  to: string;
}>;


export type D1StorageUsageQuery = { viewer: { accounts: Array<{ rows: Array<{ max: { databaseSizeBytes: number } | null, dimensions: { date: string, databaseId: string } | null }> }> } | null };

export class TypedDocumentString<TResult, TVariables>
  extends String
  implements DocumentTypeDecoration<TResult, TVariables>
{
  __apiType?: NonNullable<DocumentTypeDecoration<TResult, TVariables>['__apiType']>;
  private value: string;
  public __meta__?: Record<string, any> | undefined;

  constructor(value: string, __meta__?: Record<string, any> | undefined) {
    super(value);
    this.value = value;
    this.__meta__ = __meta__;
  }

  override toString(): string & DocumentTypeDecoration<TResult, TVariables> {
    return this.value;
  }
}

export const WorkersUsageDocument = new TypedDocumentString(`
    query WorkersUsage($accountTag: string!, $start: Time!, $end: Time!) {
  viewer {
    accounts(filter: { accountTag: $accountTag }) {
      rows: workersInvocationsAdaptive(
        limit: 10000
        filter: { datetime_geq: $start, datetime_lt: $end }
      ) {
        sum {
          requests
        }
      }
    }
  }
}
    `) as unknown as TypedDocumentString<WorkersUsageQuery, WorkersUsageQueryVariables>;
export const AiUsageDocument = new TypedDocumentString(`
    query AiUsage($accountTag: string!, $start: Time!, $end: Time!) {
  viewer {
    accounts(filter: { accountTag: $accountTag }) {
      rows: aiInferenceAdaptiveGroups(
        limit: 10000
        filter: { datetime_geq: $start, datetime_lt: $end }
      ) {
        sum {
          totalNeurons
        }
      }
    }
  }
}
    `) as unknown as TypedDocumentString<AiUsageQuery, AiUsageQueryVariables>;
export const D1UsageDocument = new TypedDocumentString(`
    query D1Usage($accountTag: string!, $today: Date!) {
  viewer {
    accounts(filter: { accountTag: $accountTag }) {
      rows: d1AnalyticsAdaptiveGroups(
        limit: 10000
        filter: { date_geq: $today, date_leq: $today }
      ) {
        sum {
          rowsRead
          rowsWritten
        }
      }
    }
  }
}
    `) as unknown as TypedDocumentString<D1UsageQuery, D1UsageQueryVariables>;
export const KvUsageDocument = new TypedDocumentString(`
    query KvUsage($accountTag: string!, $today: Date!) {
  viewer {
    accounts(filter: { accountTag: $accountTag }) {
      rows: kvOperationsAdaptiveGroups(
        limit: 10000
        filter: { date_geq: $today, date_leq: $today }
      ) {
        sum {
          requests
        }
        dimensions {
          actionType
        }
      }
    }
  }
}
    `) as unknown as TypedDocumentString<KvUsageQuery, KvUsageQueryVariables>;
export const R2OperationsUsageDocument = new TypedDocumentString(`
    query R2OperationsUsage($accountTag: string!, $start: Time!, $end: Time!) {
  viewer {
    accounts(filter: { accountTag: $accountTag }) {
      rows: r2OperationsAdaptiveGroups(
        limit: 10000
        filter: { datetime_geq: $start, datetime_lt: $end }
      ) {
        sum {
          requests
        }
        dimensions {
          actionType
        }
      }
    }
  }
}
    `) as unknown as TypedDocumentString<R2OperationsUsageQuery, R2OperationsUsageQueryVariables>;
export const R2StorageUsageDocument = new TypedDocumentString(`
    query R2StorageUsage($accountTag: string!, $start: Time!, $end: Time!) {
  viewer {
    accounts(filter: { accountTag: $accountTag }) {
      rows: r2StorageAdaptiveGroups(
        limit: 10000
        filter: { datetime_geq: $start, datetime_lt: $end }
        orderBy: [datetime_DESC]
      ) {
        max {
          payloadSize
          metadataSize
        }
        dimensions {
          datetime
          bucketName
        }
      }
    }
  }
}
    `) as unknown as TypedDocumentString<R2StorageUsageQuery, R2StorageUsageQueryVariables>;
export const KvStorageUsageDocument = new TypedDocumentString(`
    query KvStorageUsage($accountTag: string!, $from: Date!, $to: Date!) {
  viewer {
    accounts(filter: { accountTag: $accountTag }) {
      rows: kvStorageAdaptiveGroups(
        limit: 10000
        filter: { date_geq: $from, date_leq: $to }
      ) {
        max {
          byteCount
        }
        dimensions {
          date
          namespaceId
        }
      }
    }
  }
}
    `) as unknown as TypedDocumentString<KvStorageUsageQuery, KvStorageUsageQueryVariables>;
export const D1StorageUsageDocument = new TypedDocumentString(`
    query D1StorageUsage($accountTag: string!, $from: Date!, $to: Date!) {
  viewer {
    accounts(filter: { accountTag: $accountTag }) {
      rows: d1StorageAdaptiveGroups(
        limit: 10000
        filter: { date_geq: $from, date_leq: $to }
      ) {
        max {
          databaseSizeBytes
        }
        dimensions {
          date
          databaseId
        }
      }
    }
  }
}
    `) as unknown as TypedDocumentString<D1StorageUsageQuery, D1StorageUsageQueryVariables>;