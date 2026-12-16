export function IndexStatus({ status, mistral }: { status: string; mistral: boolean }) {
  if (status === "done") return <span className="status status-ok">indexiert</span>;
  if (status === "error") return <span className="status status-err">Fehler beim Indexieren</span>;
  if (status === "none") return <span className="status">kein Text</span>;
  if (status === "ocr") return <span className="status status-wait">{mistral ? "Texterkennung läuft" : "Texterkennung wartet auf Mistral-Key"}</span>;
  return <span className="status status-wait">{mistral ? "wird indexiert" : "Volltext da, semantische Suche braucht den Mistral-Key"}</span>;
}

