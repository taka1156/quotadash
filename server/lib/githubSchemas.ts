// GitHub REST API の応答のうち、このアプリが使うフィールドだけを検証するスキーマ。
// 元は Kubb が OpenAPI から生成したスキーマ（server/gen/github）で、そこから .pick() で絞る
import { z } from "zod";
import { billingAiCreditUsageReportUserSchema } from "../gen/github/zod/billingAiCreditUsageReportUserSchema";
import { billingUsageReportUserSchema } from "../gen/github/zod/billingUsageReportUserSchema";
import { billingUsageSummaryReportUserSchema } from "../gen/github/zod/billingUsageSummaryReportUserSchema";
import { codespaceSchema } from "../gen/github/zod/codespaceSchema";
import { minimalRepositorySchema } from "../gen/github/zod/minimalRepositorySchema";
import { nullableCodespaceMachineSchema } from "../gen/github/zod/nullableCodespaceMachineSchema";
import { privateUserSchema } from "../gen/github/zod/privateUserSchema";
import { repositorySchema } from "../gen/github/zod/repositorySchema";
import { workflowRunSchema } from "../gen/github/zod/workflowRunSchema";

/** GET /user */
export const UserSchema = privateUserSchema
  .pick({ login: true, name: true, avatar_url: true, html_url: true })
  .extend({
    // 今の動きに合わせて、プランやプラン名が欠けていても通す（null として扱う）
    plan: privateUserSchema.shape.plan
      .unwrap()
      .pick({ name: true })
      .partial()
      .optional(),
  });

/** GET /user/codespaces */
export const CodespacesSchema = z.object({
  total_count: z.int(),
  codespaces: z.array(
    codespaceSchema
      .pick({
        id: true,
        name: true,
        display_name: true,
        state: true,
        created_at: true,
        last_used_at: true,
        location: true,
        retention_expires_at: true,
        idle_timeout_minutes: true,
        web_url: true,
      })
      .extend({
        // ここから4つは、仕様より緩い今の動きに合わせる
        // 仕様では null にならないが、null も通す
        last_used_at: codespaceSchema.shape.last_used_at.nullable(),
        // 仕様では null のみだが、欠けていても通す（null として扱う）
        idle_timeout_minutes:
          codespaceSchema.shape.idle_timeout_minutes.nullish(),
        // 仕様では決まった値だけだが、新しい値が増えても表示できるよう文字列で受ける
        state: z.string(),
        location: z.string(),
        machine: nullableCodespaceMachineSchema
          .unwrap()
          .pick({
            name: true,
            display_name: true,
            cpus: true,
            memory_in_bytes: true,
            storage_in_bytes: true,
          })
          .nullable(),
        repository: minimalRepositorySchema.pick({
          full_name: true,
          html_url: true,
        }),
        // 仕様では必須だが、今の動きに合わせて欠けていても通す（変更なしとして扱う）
        git_status: codespaceSchema.shape.git_status
          .pick({ has_uncommitted_changes: true, has_unpushed_changes: true })
          .optional(),
      }),
  ),
});

/** GET /users/{username}/settings/billing/usage/summary */
export const BillingSummarySchema = billingUsageSummaryReportUserSchema
  .pick({ timePeriod: true })
  .extend({
    // 仕様では必須だが、今の動きに合わせて欠けていても通す（空として扱う）
    usageItems: billingUsageSummaryReportUserSchema.shape.usageItems.optional(),
  });

/** GET /users/{username}/settings/billing/usage（リポジトリ名つきの明細） */
export const BillingReportSchema = z.object({
  usageItems: z
    .array(
      billingUsageReportUserSchema.shape.usageItems
        .unwrap()
        .element.pick({
          product: true,
          sku: true,
          unitType: true,
          pricePerUnit: true,
          grossAmount: true,
          discountAmount: true,
          netAmount: true,
          repositoryName: true,
        })
        .extend({
          // 仕様では整数だが、ストレージの GB 時間など小数の明細もあるので小数も通す
          quantity: z.number(),
        }),
    )
    .optional(),
});

/** GET /users/{username}/settings/billing/ai_credit/usage */
export const AiCreditUsageSchema = billingAiCreditUsageReportUserSchema
  .pick({ timePeriod: true })
  .extend({
    // 仕様では必須だが、今の動きに合わせて欠けていても通す（空として扱う）
    usageItems:
      billingAiCreditUsageReportUserSchema.shape.usageItems.optional(),
  });

/** GET /users/{username}/repos（公開リポジトリ） */
export const PublicReposSchema = z.array(
  minimalRepositorySchema.pick({ full_name: true }),
);

/** GET /user/repos */
export const UserReposSchema = z.array(
  repositorySchema
    .pick({ full_name: true, private: true, archived: true })
    .extend({
      // 仕様では必須だが、今の動きに合わせて欠けていても通す（無効でないとして扱う）
      disabled: repositorySchema.shape.disabled.optional(),
    }),
);

/** GET /repos/{owner}/{repo}/actions/runs */
export const WorkflowRunsSchema = z.object({
  workflow_runs: z.array(
    workflowRunSchema.pick({
      id: true,
      name: true,
      display_title: true,
      head_branch: true,
      event: true,
      status: true,
      conclusion: true,
      run_number: true,
      created_at: true,
      run_started_at: true,
      updated_at: true,
      html_url: true,
    }),
  ),
});
