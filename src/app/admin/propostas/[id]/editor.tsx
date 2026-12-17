"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import type { CalmaV1 } from "@/lib/templates/calma-v1";
import type { CaseItem } from "@/lib/cases";
import { CasesPicker } from "./cases-picker";
import { Modal } from "@/components/modal";
import { saveProposal } from "../../actions";

type Data = Record<string, unknown>;

const lines = (v: string) => v.split("\n").map((s) => s.trim()).filter(Boolean);

export function Editor({ id, template, initial, library }: { id: string; template: string; initial: Data; library: CaseItem[] }) {
  const router = useRouter();
  const [data, setData] = useState<Data>(initial);
  const [saved, setSaved] = useState<Data>(initial);
  const [mode, setMode] = useState<"form" | "json">(template === "calma-v1" ? "form" : "json");
  const [json, setJson] = useState(() => JSON.stringify(initial, null, 2));
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  // saída pendente enquanto o modal "alterações não salvas" está aberto
  const [leave, setLeave] = useState<null | (() => void)>(null);

  const savedStr = JSON.stringify(saved);
  const dirty =
    mode === "json"
      ? (() => {
          try {
            return JSON.stringify(JSON.parse(json)) !== savedStr;
          } catch {
            return true;
          }
        })()
      : JSON.stringify(data) !== savedStr;

  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const bypass = useRef(false);

  // salva e diz se deu certo
  const save = async () => {
    let payload = data;
    if (mode === "json") {
      try {
        payload = JSON.parse(json);
        setData(payload);
      } catch {
        setMsg({ ok: false, text: "JSON inválido." });
        return false;
      }
    }
    const r = await saveProposal(id, payload);
    if (r.ok) {
      setSaved(payload);
      setMsg({ ok: true, text: "Salvo ✓" });
      return true;
    }
    setMsg({ ok: false, text: r.error });
    return false;
  };
  const saveNow = () => start(async () => void (await save()));
  const saveRef = useRef(saveNow);
  saveRef.current = saveNow;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "s") {
        e.preventDefault();
        saveRef.current();
      }
    };
    // recarregar/fechar a aba: aviso nativo do navegador
    const onUnload = (e: BeforeUnloadEvent) => {
      if (dirtyRef.current && !bypass.current) e.preventDefault();
    };
    // links internos do painel: modal próprio
    const onClick = (e: MouseEvent) => {
      if (!dirtyRef.current || bypass.current || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      const url = new URL(a.href, location.href);
      if (url.origin !== location.origin || (url.pathname === location.pathname && url.search === location.search)) return;
      e.preventDefault();
      e.stopPropagation();
      setLeave(() => () => router.push(url.pathname + url.search + url.hash));
    };
    // formulários fora do editor (ex.: "Sair" da conta)
    const onSubmit = (e: SubmitEvent) => {
      const f = e.target as HTMLFormElement;
      if (!dirtyRef.current || bypass.current || f.closest("[data-editor]")) return;
      e.preventDefault();
      e.stopPropagation();
      setLeave(() => () => f.requestSubmit());
    };
    addEventListener("keydown", onKey);
    addEventListener("beforeunload", onUnload);
    document.addEventListener("click", onClick, true);
    document.addEventListener("submit", onSubmit, true);
    return () => {
      removeEventListener("keydown", onKey);
      removeEventListener("beforeunload", onUnload);
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("submit", onSubmit, true);
    };
  }, [router]);

  const go = (after: () => void) => {
    bypass.current = true;
    setLeave(null);
    after();
  };

  return (
    <div data-editor>
      <div className="tabs">
        {template === "calma-v1" && (
          <a href="#" aria-current={mode === "form" ? "page" : undefined} onClick={(e) => { e.preventDefault(); if (mode === "json") { try { setData(JSON.parse(json)); } catch {} } setMode("form"); }}>
            Formulário
          </a>
        )}
        <a href="#" aria-current={mode === "json" ? "page" : undefined} onClick={(e) => { e.preventDefault(); setJson(JSON.stringify(data, null, 2)); setMode("json"); }}>
          Avançado (JSON)
        </a>
      </div>

      {mode === "form" ? (
        <CalmaForm library={library} d={data as unknown as CalmaV1} set={(patch) => { setData((x) => ({ ...x, ...patch })); setMsg(null); }} />
      ) : (
        <div className="card">
          <textarea value={json} onChange={(e) => { setJson(e.target.value); setMsg(null); }} spellCheck={false} style={{ minHeight: 560, font: "13px/1.5 ui-monospace, Menlo, monospace" }} />
        </div>
      )}

      <div className="savebar">
        {msg && <span className={msg.ok ? "muted small" : "err"}>{msg.text}</span>}
        {dirty && !msg && <span className="muted small">Alterações não salvas</span>}
        <button className="btn" onClick={saveNow} disabled={pending}>
          {pending ? "Salvando…" : "Salvar"}
        </button>
      </div>

      <Modal open={!!leave} onClose={() => setLeave(null)} title="Sair sem salvar?">
        <p className="muted" style={{ margin: 0 }}>
          Você tem alterações nesta proposta que ainda não foram salvas.
        </p>
        {msg && !msg.ok && <p className="err" style={{ margin: 0 }}>{msg.text}</p>}
        <div className="modal-actions">
          <button type="button" className="linkbtn" onClick={() => setLeave(null)}>
            Continuar editando
          </button>
          <button type="button" className="btn ghost" onClick={() => leave && go(leave)}>
            Sair sem salvar
          </button>
          <button
            type="button"
            className="btn"
            disabled={pending}
            onClick={() => {
              const after = leave;
              start(async () => {
                if ((await save()) && after) go(after);
              });
            }}
          >
            {pending ? "Salvando…" : "Salvar e sair"}
          </button>
        </div>
      </Modal>
    </div>
  );
}

function Field({ label, hint, children, group }: { label: string; hint?: string; children: React.ReactNode; group?: boolean }) {
  // group: contém outros <label> (toggles), então não pode ser um <label>
  const Tag = group ? "div" : "label";
  return (
    <Tag className="f">
      <span>{label}</span>
      {children}
      {hint && <div className="hint">{hint}</div>}
    </Tag>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="card stack" style={{ marginBottom: 16 }}>
      <h2 style={{ fontSize: 24 }}>{title}</h2>
      {children}
    </section>
  );
}

// textarea "um por linha" que mantém o texto enquanto digita
function LinesInput({ value, onChange, rows = 4 }: { value: string[]; onChange: (v: string[]) => void; rows?: number }) {
  const [text, setText] = useState(value.join("\n"));
  // valor mudou por fora (ex.: reordenar) → sincroniza
  if (lines(text).join("\n") !== value.join("\n")) setText(value.join("\n"));
  return (
    <textarea
      rows={rows}
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        onChange(lines(e.target.value));
      }}
    />
  );
}

function Rows<T>({ items, onChange, empty, render, title }: { items: T[]; onChange: (v: T[]) => void; empty: T; render: (item: T, set: (v: T) => void) => React.ReactNode; title: (i: number) => string }) {
  const move = (i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= items.length) return;
    const n = [...items];
    [n[i], n[j]] = [n[j], n[i]];
    onChange(n);
  };
  return (
    <div className="stack">
      {items.map((it, i) => (
        <div className="row-item" key={i}>
          <header>
            <span className="muted small">{title(i)}</span>
            <span className="inline">
              <button type="button" className="linkbtn small" onClick={() => move(i, -1)} aria-label="Subir">↑</button>
              <button type="button" className="linkbtn small" onClick={() => move(i, 1)} aria-label="Descer">↓</button>
              <button type="button" className="linkbtn small" onClick={() => onChange(items.filter((_, k) => k !== i))}>Remover</button>
            </span>
          </header>
          {render(it, (v) => onChange(items.map((x, k) => (k === i ? v : x))))}
        </div>
      ))}
      <div>
        <button type="button" className="btn ghost sm" onClick={() => onChange([...items, structuredClone(empty)])}>
          + Adicionar
        </button>
      </div>
    </div>
  );
}

// formas de pagamento do card: [id da aba, campo que liga/desliga, rótulo]
const PAGAMENTOS: ["pix" | "semjuros" | "parcelado", "mostrarPix" | "mostrarSemJuros" | "mostrarParcelado", (d: CalmaV1) => string][] = [
  ["pix", "mostrarPix", () => "Pix"],
  ["semjuros", "mostrarSemJuros", (d) => `${d.parcelasSemJuros}x sem juros`],
  ["parcelado", "mostrarParcelado", (d) => `Parcelado em até ${d.parcelasMax}x`],
];
// a aba escolhida, ou a primeira ligada se a escolhida foi desligada
function abaInicial(d: CalmaV1) {
  const ligadas = PAGAMENTOS.filter(([, k]) => d[k] !== false).map(([id]) => id);
  return ligadas.includes(d.abaPagamento) ? d.abaPagamento : ligadas[0] ?? "pix";
}

// total com o desconto de campanha (mesma conta do card da proposta)
function descontoTotal(d: CalmaV1) {
  const v = d.descontoValor || 0;
  return Math.max(0, d.descontoTipo === "valor" ? d.valor - v : Math.round(d.valor * (1 - v / 100) * 100) / 100);
}

function CalmaForm({ d, set, library }: { d: CalmaV1; set: (p: Partial<CalmaV1>) => void; library: CaseItem[] }) {
  const num = (v: string) => (v === "" ? 0 : Number(v.replace(",", ".")));
  return (
    <div>
      <Section title="Cliente e projeto">
        <div className="grid2">
          <Field label="Nome do cliente" hint="Aparece em “Olá, Nome,”">
            <input value={d.cliente} onChange={(e) => set({ cliente: e.target.value })} />
          </Field>
          <Field label="Validade da proposta">
            <input type="date" value={/^\d{4}-\d{2}-\d{2}$/.test(d.validade) ? d.validade : ""} onChange={(e) => set({ validade: e.target.value })} />
          </Field>
        </div>
        <Field label="Projeto" hint="Aparece no painel e na prévia do link (WhatsApp etc.)">
          <input value={d.projeto} onChange={(e) => set({ projeto: e.target.value })} />
        </Field>
        <Field label="Subtítulo do topo">
          <textarea rows={2} value={d.subtitulo} onChange={(e) => set({ subtitulo: e.target.value })} />
        </Field>
        <Field label="Faixa rolante" hint="Um item por linha">
          <LinesInput rows={3} value={d.ticker ?? []} onChange={(ticker) => set({ ticker })} />
        </Field>
        <Field label="Contato (opcional)" hint="Link de WhatsApp ou e-mail mostrado depois que o cliente aprova. Ex.: https://wa.me/5511…">
          <input value={d.contato} onChange={(e) => set({ contato: e.target.value })} placeholder="https://wa.me/55…" />
        </Field>
      </Section>

      <Section title="Cases">
        <label className="toggle">
          <input type="checkbox" checked={!!d.mostrarCases} onChange={(e) => set({ mostrarCases: e.target.checked })} />
          <span>
            <b>Mostrar seção de cases</b>
            <span className="hint">Aparece depois dos clientes. Os cases vêm da biblioteca (menu Cases).</span>
          </span>
        </label>
        {d.mostrarCases && (
          <>
            <Field label="Título da seção" hint="Use *asteriscos* para itálico e Enter para quebrar linha.">
              <textarea rows={2} value={d.casesTitulo ?? ""} onChange={(e) => set({ casesTitulo: e.target.value })} />
            </Field>
            <CasesPicker
              library={library}
              ids={d.casesIds ?? []}
              categorias={d.casesCategorias ?? []}
              onChange={(patch) => set(patch)}
            />
          </>
        )}
      </Section>

      <Section title="O que vamos entregar">
        <Field label="Descrição">
          <textarea rows={4} value={d.descricao} onChange={(e) => set({ descricao: e.target.value })} />
        </Field>
        <Rows
          items={d.grupos}
          onChange={(grupos) => set({ grupos })}
          empty={["", []] as [string, string[]]}
          title={(i) => `Entrega ${String(i + 1).padStart(2, "0")}`}
          render={(g, up) => (
            <>
              <input value={g[0]} placeholder="Título" onChange={(e) => up([e.target.value, g[1]])} />
              <LinesInput value={g[1]} onChange={(v) => up([g[0], v])} />
              <div className="hint">Um item por linha</div>
            </>
          )}
        />
        <Field label="Fica de fora" hint="Um item por linha">
          <LinesInput value={d.naoInclui} onChange={(naoInclui) => set({ naoInclui })} />
        </Field>
      </Section>

      <Section title="Etapas e prazo">
        <Field label="Título da seção" hint={`{n} vira o número de etapas por extenso (hoje: ${d.etapas.length}). Use *asteriscos* para itálico e Enter para quebrar linha.`}>
          <textarea rows={2} value={d.etapasTitulo ?? ""} onChange={(e) => set({ etapasTitulo: e.target.value })} />
        </Field>
        <Rows
          items={d.etapas}
          onChange={(etapas) => set({ etapas })}
          empty={["", ""] as [string, string]}
          title={(i) => `Passo ${i + 1}`}
          render={(s, up) => (
            <div className="grid2">
              <input value={s[0]} placeholder="Nome" onChange={(e) => up([e.target.value, s[1]])} />
              <input value={s[1]} placeholder="Descrição" onChange={(e) => up([s[0], e.target.value])} />
            </div>
          )}
        />
        <div className="grid2">
          <Field label="Prazo estimado">
            <input value={d.prazo} onChange={(e) => set({ prazo: e.target.value })} />
          </Field>
          <Field label="Início">
            <input value={d.inicio} onChange={(e) => set({ inicio: e.target.value })} />
          </Field>
        </div>
        <div className="grid2">
          <Field label="Texto do prazo">
            <textarea rows={3} value={d.prazoNota ?? ""} onChange={(e) => set({ prazoNota: e.target.value })} />
          </Field>
          <Field label="Texto do início">
            <textarea rows={3} value={d.inicioNota ?? ""} onChange={(e) => set({ inicioNota: e.target.value })} />
          </Field>
        </div>
      </Section>

      <Section title="Investimento">
        <Field label="Texto abaixo de “Investimento”" hint="Resumo do que está incluído no valor. Enter quebra linha.">
          <textarea rows={3} value={d.investimentoTexto ?? ""} onChange={(e) => set({ investimentoTexto: e.target.value })} />
        </Field>
        <div className="grid2">
          <Field label="Valor cheio no cartão (R$)" hint="Usado no 2x sem juros e no parcelado.">
            <input inputMode="decimal" value={String(d.valor)} onChange={(e) => set({ valor: num(e.target.value) })} />
          </Field>
          <Field label="Valor no Pix (R$)" hint={d.valorPix && d.valor > d.valorPix ? `Selo: ${Math.round((1 - d.valorPix / d.valor) * 100)}% de desconto` : "Vazio = mesmo valor do cartão, sem selo de desconto."}>
            <input inputMode="decimal" value={d.valorPix ? String(d.valorPix) : ""} onChange={(e) => set({ valorPix: e.target.value === "" ? 0 : num(e.target.value) })} />
          </Field>
        </div>
        <div className="grid3">
          <Field label="Parcelas sem juros">
            <div className="inline" style={{ flexWrap: "nowrap", gap: 8 }}>
              <input type="number" min={1} value={d.parcelasSemJuros} onChange={(e) => set({ parcelasSemJuros: num(e.target.value) || 1 })} style={{ width: 72, flex: "none" }} />
              <select value={d.formaSemJuros ?? "cartao"} onChange={(e) => set({ formaSemJuros: e.target.value as "cartao" | "boleto" | "ambos" })} aria-label="Forma de pagamento das parcelas sem juros">
                <option value="cartao">no cartão</option>
                <option value="boleto">via boleto mensal</option>
                <option value="ambos">via boleto ou cartão</option>
              </select>
            </div>
          </Field>
          <Field label="Parcelas no cartão (máximo)">
            <input type="number" min={1} value={d.parcelasMax} onChange={(e) => set({ parcelasMax: num(e.target.value) || 1 })} />
          </Field>
          <Field
            label="Total no parcelado (R$)"
            hint={d.valorParcelado ? `Mostra ${d.parcelasMax}x R$ ${Math.ceil(d.valorParcelado / (d.parcelasMax || 1)).toLocaleString("pt-BR")} no card, sem desconto extra.` : "Com taxas e desconto já calculados (o desconto especial não é aplicado de novo). Vazio = mostra o valor cheio, “com taxas da operadora”."}
          >
            <input inputMode="decimal" value={d.valorParcelado ? String(d.valorParcelado) : ""} onChange={(e) => set({ valorParcelado: e.target.value === "" ? 0 : num(e.target.value) })} />
          </Field>
        </div>
        <Field group label="Formas de pagamento" hint="Desligadas não aparecem na proposta. Com uma só, some o seletor de abas.">
          <div className="inline" style={{ gap: 20 }}>
            {PAGAMENTOS.map(([id, key, label]) => {
              const on = d[key] !== false;
              const ligadas = PAGAMENTOS.filter(([, k]) => d[k] !== false).length;
              return (
                <label key={id} className="toggle small" style={{ alignItems: "center" }}>
                  <input type="checkbox" checked={on} disabled={on && ligadas === 1} onChange={(e) => set({ [key]: e.target.checked } as Partial<CalmaV1>)} />
                  <span>{label(d)}</span>
                </label>
              );
            })}
          </div>
        </Field>
        <div className="grid2">
          <Field label="Aba que abre selecionada">
            <select value={abaInicial(d)} onChange={(e) => set({ abaPagamento: e.target.value as CalmaV1["abaPagamento"] })}>
              {PAGAMENTOS.filter(([, k]) => d[k] !== false).map(([id, , label]) => (
                <option key={id} value={id}>{label(d)}</option>
              ))}
            </select>
          </Field>
          <Field group label="Domínio (R$ / ano)" hint={d.dominioIncluso ? "A proposta mostra o domínio como incluso." : "Valor aproximado, pago direto ao Registro.br."}>
            <div className="inline" style={{ flexWrap: "nowrap", gap: 12 }}>
              <input inputMode="decimal" value={String(d.dominio)} disabled={!!d.dominioIncluso} onChange={(e) => set({ dominio: num(e.target.value) })} />
              <label className="toggle small" style={{ alignItems: "center", flex: "none" }}>
                <input type="checkbox" checked={!!d.dominioIncluso} onChange={(e) => set({ dominioIncluso: e.target.checked })} />
                <span>Incluso</span>
              </label>
            </div>
          </Field>
        </div>
        <div className="grid2">
          <Field label="Desconto especial (nome)" hint="Vira a tag no card. Ex.: Promocional Indicação.">
            <input value={d.descontoNome ?? ""} placeholder="Promocional Indicação" onChange={(e) => set({ descontoNome: e.target.value })} />
          </Field>
          <Field
            label="Valor do desconto"
            hint={d.descontoValor ? `Total fica R$ ${descontoTotal(d).toLocaleString("pt-BR")} (de R$ ${d.valor.toLocaleString("pt-BR")}), riscado no card.` : "Vazio = sem desconto. Aplica no Pix, nas parcelas e no total."}
          >
            <div className="inline" style={{ flexWrap: "nowrap", gap: 8 }}>
              <input inputMode="decimal" value={d.descontoValor ? String(d.descontoValor) : ""} onChange={(e) => set({ descontoValor: e.target.value === "" ? 0 : num(e.target.value) })} />
              <select value={d.descontoTipo ?? "pct"} onChange={(e) => set({ descontoTipo: e.target.value as "pct" | "valor" })} aria-label="Tipo de desconto" style={{ width: 80, flex: "none" }}>
                <option value="pct">%</option>
                <option value="valor">R$</option>
              </select>
            </div>
          </Field>
        </div>
      </Section>

      <Section title="Calma Cloud">
        <label className="toggle">
          <input type="checkbox" checked={d.mostrarCloud !== false} onChange={(e) => set({ mostrarCloud: e.target.checked })} />
          <span>
            <b>Mostrar seção Calma Cloud</b>
            <span className="hint">Domínio, hospedagem, plataforma e planos. Desligue em projetos sem site.</span>
          </span>
        </label>
        {d.mostrarCloud !== false && (
        <>
        <p className="hint" style={{ margin: 0 }}>
          Valores por mês. “Anual” é o valor mensal pagando o ano à vista; “Mensal” é cobrando mês a mês. Sem valor mensal, a proposta não mostra o seletor Mensal/Anual.
        </p>
        {d.planos.some((p) => (p[3] ?? 0) > 0) && (
          <Field label="Período que abre selecionado">
            <select value={d.cicloCloud ?? "anual"} onChange={(e) => set({ cicloCloud: e.target.value as "anual" | "mensal" })} style={{ maxWidth: 240 }}>
              <option value="anual">Anual</option>
              <option value="mensal">Mensal</option>
            </select>
          </Field>
        )}
        <Rows
          items={d.planos}
          onChange={(planos) => set({ planos })}
          empty={["", 0, "", 0] as [string, number, string, number]}
          title={(i) => `Plano ${i + 1}`}
          render={(pl, up) => (
            <>
              <div className="grid3">
                <input value={pl[0]} placeholder="Nome" onChange={(e) => up([e.target.value, pl[1], pl[2], pl[3]])} />
                <label className="f">
                  <span>R$/mês no anual</span>
                  <input inputMode="decimal" value={String(pl[1])} onChange={(e) => up([pl[0], num(e.target.value), pl[2], pl[3]])} />
                </label>
                <label className="f">
                  <span>R$/mês no mensal</span>
                  <input inputMode="decimal" value={String(pl[3] ?? "")} onChange={(e) => up([pl[0], pl[1], pl[2], e.target.value === "" ? undefined : num(e.target.value)])} />
                </label>
              </div>
              <input value={pl[2]} placeholder="Descrição" onChange={(e) => up([pl[0], pl[1], e.target.value, pl[3]])} />
            </>
          )}
        />
        </>
        )}
      </Section>
    </div>
  );
}
