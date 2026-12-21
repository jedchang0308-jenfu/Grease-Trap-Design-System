import { useState, useEffect } from "react";
import {
  acknowledge,
  operationEvent,
  pendingOperation,
  platformRequest,
} from "@/infrastructure/data/platform-api";

type Receipt = {
  outcome: "committed" | "deleted" | "unknown" | "closed";
  caseId?: string;
};
export function OperationNotice({ actor }: { actor: string }) {
  const [id, setId] = useState(() => pendingOperation(actor));
  const [receipt, setReceipt] = useState<Receipt>();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const sync = () => {
      setId(pendingOperation(actor));
      setReceipt(undefined);
      setFailed(false);
    };
    window.addEventListener(operationEvent, sync);
    return () => window.removeEventListener(operationEvent, sync);
  }, [actor]);
  if (!id) return null;
  async function inspect(close: boolean) {
    setBusy(true);
    setFailed(false);
    try {
      const result = await platformRequest<Receipt>(
        "/api/cases/operations/" + id + (close ? "/close" : ""),
        close ? { method: "POST", body: {} } : {},
      );
      if (
        !["committed", "deleted", "closed", "unknown"].includes(result.outcome)
      )
        throw Error();
      setReceipt(result);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section role="status">
      {failed && <p>暫時無法查回，請稍後再查。</p>}
      {receipt && receipt.outcome !== "unknown" ? (
        <>
          <p>
            {receipt.outcome === "closed"
              ? "原操作已取消，未寫入。"
              : receipt.outcome === "deleted"
                ? "原案件已刪除。"
                : "原操作已完成，請核對最新案件再編輯。"}
          </p>
          {receipt.outcome === "committed" && receipt.caseId && (
            <a
              href={"/cases/" + encodeURIComponent(receipt.caseId)}
              target="_blank"
              rel="noopener"
            >
              另開案件核對
            </a>
          )}
          <button onClick={() => acknowledge(actor, id)}>已確認結果</button>
        </>
      ) : (
        <>
          <p>尚未確認上次操作，請先查回，勿重複送出。</p>
          <button disabled={busy} onClick={() => void inspect(false)}>
            查回原操作
          </button>
          {receipt?.outcome === "unknown" && (
            <button disabled={busy} onClick={() => void inspect(true)}>
              取消尚未執行的操作並確認結果
            </button>
          )}
        </>
      )}
    </section>
  );
}
