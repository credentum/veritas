/**
 * Direct Arweave settlement (default): each batch becomes ONE signed ANS-104 data item
 * uploaded through ArDrive Turbo. No AO process in the path; the data item id is the
 * permanent record. Items up to 105 KiB are free on Turbo (10 MiB lifetime per wallet).
 *
 * Send-once rule (same as the AO path): once Turbo accepts the item the batch is settled;
 * a failed upload may be retried by the caller, capped there.
 */
import { createHash } from "crypto";
import { TurboFactory } from "@ardrive/turbo-sdk/node";
import { loadWallet, PendingReceipt, SettlementResult } from "./arweave-settler.js";

// Arweave allows 128 tags per item; keep a batch's per-receipt tags well under that.
export const MAX_BATCH = 50;
const UPLOAD_URL = process.env.TURBO_UPLOAD_URL; // unset = Turbo's default (upload.ardrive.io)

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");

export async function settleDirect(receipts: PendingReceipt[], publicKeyPem: string): Promise<SettlementResult[]> {
  const fail = (error: string): SettlementResult[] =>
    receipts.map((r) => ({ receipt_id: r.receipt_id, arweave_tx: null, ao_message_id: null, status: "failed", error }));

  const wallet = loadWallet();
  if (!wallet) return fail("No wallet configured");

  const payload = {
    type: "VeritasReceiptBatch",
    version: "0.2.0",
    witness_public_key: publicKeyPem,
    count: receipts.length,
    receipts: receipts.map((r) => ({
      receipt_id: r.receipt_id,
      hash: r.hash,
      signature: r.signature,
      timestamp_ms: r.timestamp_ms,
      context_sha256: sha256(r.full_payload.context), // privacy: context itself is never published
      logic_summary: r.full_payload.logic.substring(0, 200),
      action: r.full_payload.action,
      agent_id: r.full_payload.agent_id || null,
    })),
    settled_at: Date.now(),
  };

  const tags = [
    { name: "Content-Type", value: "application/json" },
    { name: "App-Name", value: "Veritas" },
    { name: "App-Version", value: "0.2.0" },
    { name: "Type", value: "VeritasReceiptBatch" },
    { name: "Receipt-Count", value: String(receipts.length) },
    { name: "Witness-Key-SHA256", value: sha256(publicKeyPem) },
    ...receipts.map((r) => ({ name: "Receipt-Id", value: r.receipt_id })),
  ];

  let id: string;
  try {
    const turbo = TurboFactory.authenticated({
      privateKey: wallet as any,
      token: "arweave",
      ...(UPLOAD_URL ? { uploadServiceConfig: { url: UPLOAD_URL } } : {}),
    });
    const res = await turbo.upload({ data: JSON.stringify(payload), dataItemOpts: { tags } });
    id = res.id;
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    console.error(`[Settler] Arweave upload failed: ${msg}`);
    return fail(msg);
  }

  console.error(`[Settler] Uploaded batch to Arweave: ${id} (${receipts.length} receipts)`);
  return receipts.map((r) => ({ receipt_id: r.receipt_id, arweave_tx: id, ao_message_id: null, status: "settled" }));
}
