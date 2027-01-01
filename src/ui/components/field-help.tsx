"use client";

import { useId, useState, type ReactNode } from "react";

export interface FieldHelpContent {
  description: string;
  note?: string;
}

export function FieldLabelHelp({
  htmlFor,
  label,
  help,
}: {
  htmlFor: string;
  label: string;
  help: FieldHelpContent;
}) {
  const labelId = useId();
  return (
    <div className="field-label-row">
      <label id={labelId} htmlFor={htmlFor}>
        {label}
      </label>
      <FieldHelpButton help={help} title={label} />
    </div>
  );
}

function showDialog(dialog: HTMLDialogElement | null) {
  dialog?.showModal();
}

const icon = (
  <span className="field-help-icon" aria-hidden="true">
    ?
  </span>
);
const caption = <span>說明</span>;

export function FieldHelpButton({
  title,
  ariaLabel = `${title}說明`,
  help,
  reference,
  showText = true,
}: {
  title: string;
  ariaLabel?: string;
  help: FieldHelpContent;
  reference?: ReactNode;
  showText?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const titleId = useId();
  const descriptionId = useId();
  const label = reference ? `${ariaLabel}與參考表` : ariaLabel;

  return (
    <>
      <button
        type="button"
        className={`field-help-trigger${reference ? " has-reference" : ""}`}
        aria-label={label}
        aria-haspopup="dialog"
        title={label}
        onClick={() => setOpen(true)}
      >
        {icon}
        {showText ? caption : null}
      </button>
      {open && (
        <dialog
          ref={showDialog}
          className={`field-help-dialog${reference ? " has-reference" : ""}`}
          aria-labelledby={titleId}
          aria-describedby={descriptionId}
          onClose={() => setOpen(false)}
          onClick={({ target, currentTarget }) => {
            if (target === currentTarget) currentTarget.close();
          }}
        >
          <div className="dialog-body">
            <h2 id={titleId}>
              {title}
              {reference ? "說明與參考表" : "說明"}
            </h2>
            <p id={descriptionId}>{help.description}</p>
            {help.note ? <p className="field-help-note">{help.note}</p> : null}
            {reference ? (
              <div className="field-help-reference">{reference}</div>
            ) : null}
            <div className="button-row end">
              <button
                type="button"
                className="button secondary"
                onClick={(event) =>
                  event.currentTarget.closest("dialog")?.close()
                }
              >
                {reference ? "關閉" : "關閉說明"}
              </button>
            </div>
          </div>
        </dialog>
      )}
    </>
  );
}
