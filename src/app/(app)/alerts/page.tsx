import { Bell, BellRing, CircleCheck, MessageCircle, Play } from "lucide-react";
import { runAlertsAction, saveCoachAction, saveRuleParamsAction, toggleRuleAction } from "@/app/(app)/alerts/actions";
import { EmptyState } from "@/components/illustrations";
import { CardHead, PageHead } from "@/components/page-head";
import { agentProvider } from "@/lib/agent";
import { type AlertArea, AREA_LABEL, getRules, recentAlerts } from "@/lib/alerts";
import { getCoach, isPaused } from "@/lib/coach";
import { getChatId } from "@/lib/telegram";
import { fmtShort, fmtTime } from "@/lib/time";

const WEEKDAYS = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
const STATUS: Record<string, string> = { sent: "gesendet", pending: "wartet", failed: "Fehler", muted: "stumm" };

export default async function AlertsPage({ searchParams }: { searchParams: Promise<{ ok?: string }> }) {
  const sp = await searchParams;
  const [rules, recent, coach, chat] = await Promise.all([getRules(), recentAlerts(40), getCoach(), getChatId()]);
  const paused = isPaused(coach);
  const areas = [...new Set(rules.map((r) => r.area))] as AlertArea[];
  const provider = agentProvider();

  return (
    <div className="area-alerts">
      <PageHead
        area="alerts"
        title="Alerts & Coach"
        sub={`${rules.filter((r) => r.enabled).length} von ${rules.length} Regeln aktiv · Telegram ${chat ? "verbunden" : "nicht verbunden"}`}
      >
        <form action={runAlertsAction}>
          <button className="button-outline" type="submit">
            <Play aria-hidden /> Jetzt prüfen
          </button>
        </form>
      </PageHead>
      {sp.ok && (
        <p className="card notice">
          <CircleCheck aria-hidden /> {sp.ok}
        </p>
      )}
      <div className="grid cols-main-side">
        <div className="stack-lg">
          {areas.map((area) => (
            <section key={area} className="card">
              <CardHead area="alerts" Icon={Bell} title={AREA_LABEL[area]} />
              {rules
                .filter((r) => r.area === area)
                .map((r) => (
                  <div key={r.key} className="toggle-row">
                    <span>
                      <b>{r.name}</b>
                      <span className="small muted" style={{ display: "block" }}>
                        {r.description}
                      </span>
                    </span>
                    <form action={toggleRuleAction}>
                      <input type="hidden" name="key" value={r.key} />
                      <input type="hidden" name="enabled" value={r.enabled ? "0" : "1"} />
                      <button className="switch" type="submit" aria-pressed={r.enabled} aria-label={`${r.name} ${r.enabled ? "ausschalten" : "einschalten"}`}>
                        {r.enabled ? "an" : "aus"}
                      </button>
                    </form>
                    {Object.keys(r.params).length > 0 && r.enabled && (
                      <form action={saveRuleParamsAction} className="params">
                        <input type="hidden" name="key" value={r.key} />
                        {Object.entries(r.params).map(([k, p]) => (
                          <div key={k} className="field">
                            <label className="small muted" htmlFor={`${r.key}-${k}`}>
                              {p.label}
                            </label>
                            <input id={`${r.key}-${k}`} className="input" name={`p_${k}`} defaultValue={String(p.value).replace(".", ",")} inputMode="decimal" />
                          </div>
                        ))}
                        <button className="button-outline" type="submit">
                          Speichern
                        </button>
                      </form>
                    )}
                  </div>
                ))}
            </section>
          ))}
        </div>

        <aside className="stack-lg">
          <form action={saveCoachAction} className="card stack">
            <CardHead area="alerts" Icon={MessageCircle} title="Kalorien-Coach" />
            <p className="small muted">
              Meldet sich um 11, 15, 19 und 21:15 Uhr nur, wenn du hinter der Soll-Kurve liegst (25 % bis 11 Uhr, 55 % bis 15 Uhr, 80 % bis 19 Uhr). Ruhezeit 22 bis 7 Uhr.
              {paused && coach.enabled && coach.pausedUntil ? ` Pausiert bis ${fmtTime(new Date(coach.pausedUntil))} Uhr.` : ""}
            </p>
            <select className="input" name="enabled" defaultValue={coach.enabled ? "1" : "0"} aria-label="Coach an oder aus">
              <option value="1">Coach an</option>
              <option value="0">Coach aus</option>
            </select>
            <div className="field-row">
              <div className="field">
                <label htmlFor="maxPerDay">Max. Nachrichten/Tag</label>
                <input id="maxPerDay" className="input" name="maxPerDay" defaultValue={coach.maxPerDay} inputMode="numeric" />
              </div>
              <div className="field">
                <label htmlFor="margin">Melden ab Rückstand (kcal)</label>
                <input id="margin" className="input" name="margin" defaultValue={coach.margin} inputMode="numeric" />
              </div>
            </div>
            <fieldset className="field" style={{ border: 0 }}>
              <label>Wiege-Erinnerung um 7:45 an</label>
              <div className="chips" style={{ margin: 0, flexWrap: "wrap" }}>
                {WEEKDAYS.map((d, i) => (
                  <label key={d} className="chip">
                    <input type="checkbox" name="weighDays" value={i} defaultChecked={coach.weighDays.includes(i)} /> {d}
                  </label>
                ))}
              </div>
            </fieldset>
            {paused && coach.enabled && <input type="hidden" name="resume" value="1" />}
            <button className="button button-area" type="submit">
              {paused && coach.enabled ? "Speichern und Pause beenden" : "Speichern"}
            </button>
          </form>

          <section className="card">
            <CardHead area="alerts" Icon={BellRing} title="Telegram-Bot" />
            <p className="small muted">
              Befehle: /heute, /rest, /essen 600 Döner 30p, /gewicht 72,4, /bar 12 Döner, /training, /satz Bankdrücken 3x8 60, /gewohnheiten, /aufgabe …, /erledigt, /geld, /aktien,
              /woche, /pause.
            </p>
            <p className="small muted" style={{ marginTop: 8 }}>
              KI-Agent: {provider === "claude" ? "Claude ist aktiv." : provider === "mistral" ? "Mistral ist aktiv." : "aus (kein ANTHROPIC_API_KEY oder MISTRAL_API_KEY)."} Mit KI
              verstehe ich freien Text und Fotos; Änderungen außer Essen, Gewicht, Gewohnheiten, Bargeld und Training bestätigst du per Button.
            </p>
          </section>

          <section className="card">
            <CardHead area="alerts" Icon={Bell} title="Letzte Hinweise" />
            {recent.length ? (
              recent.map((a) => (
                <div key={a.id} className="alert-item">
                  <b>{a.title}</b>{" "}
                  <span className="small muted">
                    {fmtShort(a.createdAt)} · {STATUS[a.status] ?? a.status}
                  </span>
                  <p>{a.body}</p>
                </div>
              ))
            ) : (
              <EmptyState kind="alerts" title="Noch keine Hinweise">
                Sobald eine Regel anschlägt, steht es hier und kommt per Telegram.
              </EmptyState>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
