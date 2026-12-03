import crypto from "node:crypto";
import { z } from "zod";
import { env } from "../../config/env.js";
import { BadRequestError, PaymentGatewayError } from "../../common/errors/api-error.js";

const PAYSTACK_REQUEST_TIMEOUT_MS = 12_000;

export const paystackTransactionDataSchema = z.object({
  id: z.union([z.number(), z.string()]),
  status: z.string().min(1),
  reference: z.string().min(1),
  amount: z.number().int().positive(),
  currency: z.literal("NGN"),
  paid_at: z.string().nullable().optional(),
  channel: z.string().nullable().optional(),
  gateway_response: z.string().nullable().optional(),
});

export const paystackVerifyApiResponseSchema = z.object({
  status: z.boolean(),
  message: z.string().optional(),
  data: paystackTransactionDataSchema.nullable().optional(),
});

export const paystackInitApiResponseSchema = z.object({
  status: z.boolean(),
  message: z.string().optional(),
  data: z
    .object({
      authorization_url: z.string().url(),
      access_code: z.string().min(1),
      reference: z.string().min(1),
    })
    .nullable()
    .optional(),
});

export const paystackRefundApiResponseSchema = z.object({
  status: z.boolean(),
  message: z.string().optional(),
  data: z
    .object({
      id: z.union([z.number(), z.string()]),
      transaction: z.union([z.number(), z.string(), z.record(z.string(), z.unknown())]).optional(),
      reference: z.string().optional(),
      amount: z.number().int().positive(),
      currency: z.literal("NGN"),
      status: z.string().min(1),
      refunded_at: z.string().nullable().optional(),
    })
    .nullable()
    .optional(),
});

const paystackBanksResponseSchema = z
  .object({
    status: z.boolean(),
    message: z.string().optional(),
    data: z
      .array(
        z
          .object({
            name: z.string().min(1),
            code: z.string().min(1),
            active: z.boolean().optional(),
          })
          .passthrough(),
      )
      .optional(),
  })
  .passthrough();

const paystackResolveAccountResponseSchema = z
  .object({
    status: z.boolean(),
    message: z.string().optional(),
    data: z
      .object({ account_number: z.string().min(4), account_name: z.string().min(1) })
      .passthrough()
      .optional(),
  })
  .passthrough();

const paystackRecipientResponseSchema = z
  .object({
    status: z.boolean(),
    message: z.string().optional(),
    data: z
      .object({ recipient_code: z.string().min(1), name: z.string().min(1), active: z.boolean() })
      .passthrough()
      .optional(),
  })
  .passthrough();

const paystackTransferResponseSchema = z
  .object({
    status: z.boolean(),
    message: z.string().optional(),
    data: z
      .object({
        id: z.union([z.number(), z.string()]),
        reference: z.string().min(1),
        transfer_code: z.string().min(1),
        status: z.string().min(1),
        amount: z.number().int().positive(),
        currency: z.literal("NGN"),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

const paystackTransferVerifyResponseSchema = z
  .object({
    status: z.boolean(),
    message: z.string().optional(),
    data: z
      .object({
        id: z.union([z.number(), z.string()]).optional(),
        reference: z.string().min(1),
        transfer_code: z.string().optional(),
        status: z.string().min(1),
        amount: z.number().int().positive(),
        currency: z.literal("NGN"),
      })
      .passthrough()
      .optional(),
  })
  .passthrough();

export interface InitializePaymentParams {
  email: string;
  amountMinor: number;
  reference: string;
  callbackUrl?: string;
  metadata?: Record<string, unknown>;
}

export interface InitializePaymentResult {
  authorizationUrl: string;
  accessCode: string;
  reference: string;
}

export interface VerifyPaymentResult {
  status: "success" | "failed" | "abandoned" | "pending";
  reference: string;
  amountMinor: number;
  currency: string;
  transactionId?: string | number;
  paidAt?: Date;
  channel?: string;
  rawResponse?: unknown;
}

export interface CreateRefundParams {
  transactionReferenceOrId: string;
  amountMinor?: number | undefined;
  merchantNote?: string | undefined;
}

export interface CreateRefundResult {
  status: "processed" | "pending" | "failed";
  refundId: string | number;
  reference: string;
  amountMinor: number;
  currency: string;
  refundedAt?: Date | undefined;
  rawResponse?: unknown;
}

export interface PaystackBank {
  name: string;
  code: string;
}

export interface ResolvedBankAccount {
  accountName: string;
}

export interface PaystackTransferResult {
  reference: string;
  transferCode: string;
  status: "pending" | "success" | "failed" | "reversed" | "unknown";
  amountMinor: number;
  currency: "NGN";
  providerId?: string;
}

export class PaystackService {
  private secretKey: string;
  private signingSecret: string;
  private isMock: boolean;

  constructor(options?: {
    secretKey?: string;
    isMock?: boolean;
    isProduction?: boolean;
    environment?: "development" | "test" | "staging" | "production";
    mockIntegrations?: boolean;
  }) {
    this.secretKey = options?.secretKey || env.PAYSTACK_SECRET_KEY || "";
    // Paystack signs X-Paystack-Signature with the account secret key.
    // A separate webhook secret is not part of Paystack's signature contract.
    this.signingSecret = this.secretKey;

    const environment = options?.environment ?? env.NODE_ENV;
    const mockIntegrations = options?.mockIntegrations ?? env.MOCK_INTEGRATIONS;
    const isProd = options?.isProduction ?? environment === "production";

    if (environment === "production" || isProd) {
      if (!/^sk_live_[a-zA-Z0-9]+$/.test(this.secretKey)) {
        throw new Error(
          "PaystackService: Valid live secret key (sk_live_...) is required in production.",
        );
      }
      this.isMock = false;
    } else {
      if (environment === "staging" && !/^sk_test_[a-zA-Z0-9]+$/.test(this.secretKey)) {
        throw new Error("PaystackService: Staging requires a genuine Paystack test secret key.");
      }
      if (environment === "test" && this.secretKey.startsWith("sk_live_")) {
        throw new Error("PaystackService: Live credentials are forbidden in test.");
      }
      if (environment === "development" && this.secretKey.startsWith("sk_live_")) {
        throw new Error("PaystackService: Live credentials are restricted in development.");
      }
      const requestedMock = options?.isMock ?? mockIntegrations;
      if (requestedMock && environment !== "development" && environment !== "test") {
        throw new Error(`PaystackService: Mock mode is forbidden in ${environment}.`);
      }
      this.isMock = requestedMock;
    }
  }

  async initializeTransaction(params: InitializePaymentParams): Promise<InitializePaymentResult> {
    if (!params.reference || params.reference.trim().length === 0) {
      throw new BadRequestError("Payment reference is required for initialization");
    }

    if (this.isMock) {
      if (env.NODE_ENV === "production") {
        throw new Error("Mock payment provider is strictly forbidden in production.");
      }
      return {
        authorizationUrl: `https://checkout.paystack.com/mock-checkout-${params.reference}`,
        accessCode: `mock_code_${params.reference}`,
        reference: params.reference,
      };
    }

    let response: Response;
    try {
      response = await fetch("https://api.paystack.co/transaction/initialize", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.secretKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          email: params.email,
          amount: params.amountMinor,
          reference: params.reference,
          callback_url: params.callbackUrl,
          metadata: params.metadata,
        }),
        signal: AbortSignal.timeout(PAYSTACK_REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      throw new PaymentGatewayError("Paystack transaction initialization network failure", error);
    }

    if (!response.ok) {
      throw new PaymentGatewayError(
        `Paystack transaction initialization failed with status ${response.status}`,
      );
    }

    let rawJson: unknown;
    try {
      rawJson = await response.json();
    } catch (error) {
      throw new PaymentGatewayError("Invalid JSON from Paystack initialization response", error);
    }

    const parseResult = paystackInitApiResponseSchema.safeParse(rawJson);

    if (!parseResult.success) {
      throw new BadRequestError(
        `Paystack initialization response invalid: ${parseResult.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(", ")}`,
      );
    }

    const data = parseResult.data;
    if (!data.status || !data.data) {
      throw new BadRequestError(
        `Paystack transaction initialization failed: ${data.message || "Unknown error"}`,
      );
    }

    if (!data.data.authorization_url || data.data.authorization_url.trim().length === 0) {
      throw new BadRequestError("Paystack initialization did not return an authorization URL");
    }

    // Strict reference match: Paystack must echo back the exact reference supplied by CHOVIA
    if (data.data.reference !== params.reference) {
      throw new BadRequestError(
        `Paystack initialization reference mismatch: requested "${params.reference}" but provider returned "${data.data.reference}"`,
      );
    }

    return {
      authorizationUrl: data.data.authorization_url,
      accessCode: data.data.access_code,
      reference: data.data.reference,
    };
  }

  async verifyTransaction(
    reference: string,
    expectedAmountMinor?: number,
  ): Promise<VerifyPaymentResult> {
    if (!reference || reference.trim().length === 0) {
      throw new BadRequestError("Transaction reference is required for verification");
    }

    if (this.isMock) {
      if (env.NODE_ENV === "production") {
        throw new Error("Mock payment verification is strictly forbidden in production.");
      }
      // In mock mode, only succeed if reference is not flagged as failed
      const isSimulatedFailure = reference.includes("FAIL");
      return {
        status: isSimulatedFailure ? "failed" : "success",
        reference,
        amountMinor: expectedAmountMinor ?? 250000,
        currency: "NGN",
        transactionId: "mock_tx_12345",
        paidAt: new Date(),
        channel: "card",
        rawResponse: { mock: true, status: isSimulatedFailure ? "failed" : "success" },
      };
    }

    let response: Response;
    try {
      response = await fetch(
        `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
        {
          headers: {
            Authorization: `Bearer ${this.secretKey}`,
          },
          signal: AbortSignal.timeout(PAYSTACK_REQUEST_TIMEOUT_MS),
        },
      );
    } catch (error) {
      throw new PaymentGatewayError("Paystack verification network failure", error);
    }

    // Distinguish provider server outage (5xx), auth failures (401), or rate limits (429) from transaction outcome
    if (response.status >= 500 || response.status === 401 || response.status === 429) {
      throw new PaymentGatewayError(
        `Paystack verification service temporarily unavailable (HTTP ${response.status})`,
      );
    }

    let rawJson: unknown;
    try {
      rawJson = await response.json();
    } catch (error) {
      throw new PaymentGatewayError("Invalid JSON from Paystack verification response", error);
    }

    const parseResult = paystackVerifyApiResponseSchema.safeParse(rawJson);

    if (!parseResult.success) {
      throw new PaymentGatewayError(
        `Paystack verification response validation failed: ${parseResult.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(", ")}`,
      );
    }

    const payload = parseResult.data;
    if (!payload.status || !payload.data) {
      return {
        status: "failed",
        reference,
        amountMinor: 0,
        currency: "NGN",
        rawResponse: rawJson,
      };
    }

    const txData = payload.data;

    // Strict reference match
    if (txData.reference !== reference) {
      throw new BadRequestError(
        `Paystack verification reference mismatch: requested ${reference} but provider returned ${txData.reference}`,
      );
    }

    // Strict amount match
    if (expectedAmountMinor !== undefined && txData.amount !== expectedAmountMinor) {
      throw new BadRequestError(
        `Paystack verification amount mismatch: expected ${expectedAmountMinor} kobo but received ${txData.amount} kobo`,
      );
    }

    const isSuccess = txData.status === "success";
    const status: VerifyPaymentResult["status"] = isSuccess
      ? "success"
      : txData.status === "abandoned"
        ? "abandoned"
        : txData.status === "pending"
          ? "pending"
          : "failed";

    const result: VerifyPaymentResult = {
      status,
      reference: txData.reference,
      amountMinor: txData.amount,
      currency: txData.currency,
      transactionId: txData.id,
      rawResponse: txData,
    };

    if (txData.paid_at) {
      result.paidAt = new Date(txData.paid_at);
    }
    if (txData.channel) {
      result.channel = txData.channel;
    }

    return result;
  }

  async createRefund(params: CreateRefundParams): Promise<CreateRefundResult> {
    if (!params.transactionReferenceOrId) {
      throw new BadRequestError("Transaction reference or ID is required for refund");
    }

    if (this.isMock) {
      if (env.NODE_ENV === "production") {
        throw new Error("Mock refund is strictly forbidden in production.");
      }
      return {
        status: "processed",
        refundId: `mock_ref_${Date.now()}`,
        reference: String(params.transactionReferenceOrId),
        amountMinor: params.amountMinor ?? 100000,
        currency: "NGN",
        refundedAt: new Date(),
        rawResponse: { mock: true, status: "processed" },
      };
    }

    let response: Response;
    try {
      response = await fetch("https://api.paystack.co/refund", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.secretKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          transaction: params.transactionReferenceOrId,
          ...(params.amountMinor ? { amount: params.amountMinor } : {}),
          ...(params.merchantNote ? { merchant_note: params.merchantNote } : {}),
        }),
        signal: AbortSignal.timeout(PAYSTACK_REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      throw new PaymentGatewayError("Paystack refund network failure", error);
    }

    if (response.status >= 500 || response.status === 401 || response.status === 429) {
      throw new PaymentGatewayError(`Paystack refund gateway error (HTTP ${response.status})`);
    }

    let rawJson: unknown;
    try {
      rawJson = await response.json();
    } catch (error) {
      throw new PaymentGatewayError("Invalid JSON from Paystack refund response", error);
    }

    const parsed = paystackRefundApiResponseSchema.safeParse(rawJson);
    if (!parsed.success) {
      throw new PaymentGatewayError(
        `Paystack refund response invalid: ${parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join(", ")}`,
      );
    }

    const payload = parsed.data;
    if (!payload.status || !payload.data) {
      return {
        status: "failed",
        refundId: "unknown",
        reference: String(params.transactionReferenceOrId),
        amountMinor: params.amountMinor ?? 0,
        currency: "NGN",
        rawResponse: rawJson,
      };
    }

    const refundData = payload.data;
    const refundStatus =
      refundData.status === "processed"
        ? "processed"
        : refundData.status === "pending"
          ? "pending"
          : "failed";

    return {
      status: refundStatus,
      refundId: refundData.id,
      reference: refundData.reference || String(params.transactionReferenceOrId),
      amountMinor: refundData.amount,
      currency: refundData.currency,
      refundedAt: refundData.refunded_at ? new Date(refundData.refunded_at) : undefined,
      rawResponse: refundData,
    };
  }

  async listNigerianBanks(): Promise<PaystackBank[]> {
    const raw = await this.requestProvider(
      "/bank?currency=NGN",
      { method: "GET" },
      "Paystack bank list",
    );
    const parsed = paystackBanksResponseSchema.safeParse(raw);
    if (!parsed.success || !parsed.data.status || !parsed.data.data) {
      throw new PaymentGatewayError("Paystack returned an invalid bank list");
    }
    return parsed.data.data
      .filter((bank) => bank.active !== false)
      .map(({ name, code }) => ({ name, code }));
  }

  async resolveBankAccount(accountNumber: string, bankCode: string): Promise<ResolvedBankAccount> {
    if (!/^\d{10}$/.test(accountNumber) || !bankCode.trim()) {
      throw new BadRequestError("A valid Nigerian account number and bank code are required");
    }
    const query = new URLSearchParams({ account_number: accountNumber, bank_code: bankCode });
    const raw = await this.requestProvider(
      `/bank/resolve?${query.toString()}`,
      { method: "GET" },
      "Paystack account resolution",
    );
    const parsed = paystackResolveAccountResponseSchema.safeParse(raw);
    if (!parsed.success || !parsed.data.status || !parsed.data.data) {
      throw new PaymentGatewayError("Paystack could not verify this bank account");
    }
    if (parsed.data.data.account_number.slice(-4) !== accountNumber.slice(-4)) {
      throw new PaymentGatewayError("Paystack returned a different bank account");
    }
    return { accountName: parsed.data.data.account_name };
  }

  async createTransferRecipient(params: {
    name: string;
    accountNumber: string;
    bankCode: string;
  }): Promise<{ recipientCode: string; name: string }> {
    if (!params.name.trim() || !/^\d{10}$/.test(params.accountNumber) || !params.bankCode.trim()) {
      throw new BadRequestError(
        "Verified account holder name and Nigerian bank details are required",
      );
    }
    const raw = await this.requestProvider(
      "/transferrecipient",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          type: "nuban",
          name: params.name,
          account_number: params.accountNumber,
          bank_code: params.bankCode,
          currency: "NGN",
        }),
      },
      "Paystack recipient creation",
    );
    const parsed = paystackRecipientResponseSchema.safeParse(raw);
    if (!parsed.success || !parsed.data.status || !parsed.data.data?.active) {
      throw new PaymentGatewayError("Paystack did not create an active transfer recipient");
    }
    return { recipientCode: parsed.data.data.recipient_code, name: parsed.data.data.name };
  }

  async initiateTransfer(params: {
    recipientCode: string;
    amountMinor: number;
    reference: string;
    reason: string;
  }): Promise<PaystackTransferResult> {
    if (
      !params.recipientCode.trim() ||
      !Number.isSafeInteger(params.amountMinor) ||
      params.amountMinor <= 0 ||
      !params.reference.trim() ||
      !params.reason.trim()
    ) {
      throw new BadRequestError(
        "A verified recipient, positive kobo amount, unique reference, and reason are required",
      );
    }
    const raw = await this.requestProvider(
      "/transfer",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          source: "balance",
          amount: params.amountMinor,
          recipient: params.recipientCode,
          reference: params.reference,
          reason: params.reason,
        }),
      },
      "Paystack transfer initiation",
    );
    const parsed = paystackTransferResponseSchema.safeParse(raw);
    if (!parsed.success || !parsed.data.status || !parsed.data.data) {
      throw new PaymentGatewayError("Paystack returned an invalid transfer response");
    }
    const transfer = parsed.data.data;
    if (
      transfer.reference !== params.reference ||
      transfer.amount !== params.amountMinor ||
      transfer.currency !== "NGN"
    ) {
      throw new PaymentGatewayError(
        "Paystack transfer response does not match the requested transfer",
      );
    }
    return {
      reference: transfer.reference,
      transferCode: transfer.transfer_code,
      status: mapTransferStatus(transfer.status),
      amountMinor: transfer.amount,
      currency: transfer.currency,
      providerId: String(transfer.id),
    };
  }

  async verifyTransfer(reference: string): Promise<PaystackTransferResult> {
    if (!reference.trim())
      throw new BadRequestError("Transfer reference is required for verification");
    const raw = await this.requestProvider(
      `/transfer/verify/${encodeURIComponent(reference)}`,
      { method: "GET" },
      "Paystack transfer verification",
    );
    const parsed = paystackTransferVerifyResponseSchema.safeParse(raw);
    if (!parsed.success || !parsed.data.status || !parsed.data.data) {
      throw new PaymentGatewayError("Paystack returned an invalid transfer verification response");
    }
    const transfer = parsed.data.data;
    if (transfer.reference !== reference || transfer.currency !== "NGN") {
      throw new PaymentGatewayError(
        "Paystack transfer verification reference or currency mismatch",
      );
    }
    return {
      reference: transfer.reference,
      transferCode: transfer.transfer_code ?? "",
      status: mapTransferStatus(transfer.status),
      amountMinor: transfer.amount,
      currency: transfer.currency,
      ...(transfer.id ? { providerId: String(transfer.id) } : {}),
    };
  }

  private async requestProvider(
    path: string,
    init: RequestInit,
    operation: string,
  ): Promise<unknown> {
    if (this.isMock) throw new PaymentGatewayError(`${operation} is unavailable in mock mode`);
    let response: Response;
    try {
      response = await fetch(`https://api.paystack.co${path}`, {
        ...init,
        headers: { Authorization: `Bearer ${this.secretKey}`, ...init.headers },
        signal: AbortSignal.timeout(PAYSTACK_REQUEST_TIMEOUT_MS),
      });
    } catch (error) {
      throw new PaymentGatewayError(`${operation} request outcome is unknown`, error);
    }
    if (!response.ok) {
      throw new PaymentGatewayError(`${operation} failed with HTTP ${response.status}`);
    }
    try {
      return await response.json();
    } catch (error) {
      throw new PaymentGatewayError(`${operation} returned invalid JSON`, error);
    }
  }

  verifyWebhookSignature(rawBody: string | Buffer, signature: string): boolean {
    if (!signature || !rawBody) {
      return false;
    }
    if (!this.signingSecret) {
      return false;
    }

    if (this.isMock && signature === "mock_paystack_signature" && env.NODE_ENV !== "production") {
      return true;
    }

    if (!/^[0-9a-f]{128}$/i.test(signature)) return false;
    const computedHmac = crypto.createHmac("sha512", this.signingSecret).update(rawBody).digest();
    const suppliedHmac = Buffer.from(signature, "hex");
    return (
      suppliedHmac.length === computedHmac.length &&
      crypto.timingSafeEqual(suppliedHmac, computedHmac)
    );
  }
}

function mapTransferStatus(status: string): PaystackTransferResult["status"] {
  switch (status.toLowerCase()) {
    case "success":
      return "success";
    case "pending":
    case "otp":
      return "pending";
    case "failed":
      return "failed";
    case "reversed":
      return "reversed";
    default:
      return "unknown";
  }
}

export const paystackService = new PaystackService();
