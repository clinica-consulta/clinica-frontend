import { useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, LabelList, Line, LineChart, XAxis, YAxis } from "recharts";
import { AlertTriangle, CircleAlert, Database, Download, FileUp, Gauge, RefreshCw, Thermometer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from "@/components/ui/chart";
import { EmptyHint, Field, Modal, PageHeader, Section, SelectField } from "@/components/page-kit";
import { ApiError, dadosApi, type FiltrosIndicadores, type FonteDados, type Indicador, type LoteImportacao, type ResumoSensor } from "@/lib/api";
import { useClinic } from "@/lib/clinic-store";

/* ---------- Formatação ---------- */

const numero = (value: number, digits = 1) => new Intl.NumberFormat("pt-BR", { maximumFractionDigits: digits }).format(value);
const moeda = (value: number) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
const porcento = (value: number | null | undefined) => (value == null ? "sem dados" : `${numero(value)}%`);

function valorIndicador(item: Indicador) {
  if (item.valor == null) return "sem dados";
  if (item.unidade === "R$") return moeda(item.valor);
  if (item.unidade === "%") return `${numero(item.valor)}%`;
  return `${numero(item.valor)} ${item.unidade}`;
}

const mesCurto = (mes: string) => {
  const [ano, m] = mes.split("-");
  const nome = new Intl.DateTimeFormat("pt-BR", { month: "short" }).format(new Date(Number(ano), Number(m) - 1, 1)).replace(".", "");
  return `${nome}/${ano?.slice(2)}`;
};

const dataHora = (value: string | null) => (value ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(value)) : "—");

const mensagemErro = (error: unknown) => (error instanceof Error ? error.message : "Não foi possível carregar os dados.");

const fontes: { value: FonteDados; label: string }[] = [
  { value: "todas", label: "Todas" },
  { value: "historico", label: "Histórico importado" },
  { value: "sistema", label: "Consultas do sistema" },
];

const completudeRotulos: Record<string, string> = { idadePaciente: "Idade do paciente", confirmouPresenca: "Confirmação de presença", convenio: "Convênio", canal: "Canal de agendamento" };

/* ---------- Página ---------- */

export function AdminIndicatorsPage() {
  const { specialties, session } = useClinic();
  const isAdmin = session?.role === "admin";
  const [filtros, setFiltros] = useState<FiltrosIndicadores>({ fonte: "todas" });
  const [exportando, setExportando] = useState(false);
  const queryClient = useQueryClient();

  const indicadores = useQuery({ queryKey: ["indicadores", filtros], queryFn: () => dadosApi.indicadores(filtros), placeholderData: (anterior) => anterior });
  const dados = indicadores.data;

  // Especialidades do catálogo + as que aparecem nos dados (o histórico pode ter nomes já inativos).
  const especialidades = useMemo(() => {
    const nomes = new Set(specialties.map((item) => item.name));
    dados?.porEspecialidade.forEach((item) => nomes.add(item.especialidade));
    return [...nomes].sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [specialties, dados]);

  const muda = (chave: keyof FiltrosIndicadores, valor: string) => setFiltros((atual) => ({ ...atual, [chave]: valor || undefined }));
  const temFiltro = Boolean(filtros.de || filtros.ate || filtros.especialidade || (filtros.fonte && filtros.fonte !== "todas"));

  const exportar = async () => {
    setExportando(true);
    try {
      await dadosApi.exportarCsv(filtros);
      toast.success("Planilha de atendimentos tratados baixada");
    } catch (error) {
      toast.error(mensagemErro(error));
    } finally {
      setExportando(false);
    }
  };

  const atualizar = () => void queryClient.invalidateQueries({ predicate: (query) => ["indicadores", "dados", "telemetria"].includes(String(query.queryKey[0])) });

  return <>
    <PageHeader
      eyebrow="Ciência de dados"
      title="Indicadores e dados"
      description="Absenteísmo, cancelamentos e antecedência calculados a partir do histórico importado e das consultas do sistema, com a qualidade dos dados e os sensores da clínica."
      mobileDescription="Indicadores, qualidade dos dados e sensores da clínica."
      aside={<div className="flex flex-wrap gap-2">
        <Button variant="outline" onClick={atualizar} disabled={indicadores.isFetching}><RefreshCw className={indicadores.isFetching ? "animate-spin" : ""} />Atualizar</Button>
        <Button onClick={() => void exportar()} disabled={exportando}><Download />{exportando ? "Gerando..." : "Exportar CSV"}</Button>
      </div>}
    />

    {/* Filtros */}
    <section aria-label="Filtros" className="surface mb-6 grid gap-3 p-4 sm:grid-cols-2 md:p-6 lg:grid-cols-[1fr_1fr_1.3fr_1.3fr_auto] lg:items-end">
      <Field label="De" type="date" value={filtros.de ?? ""} max={filtros.ate} onChange={(event) => muda("de", event.target.value)} />
      <Field label="Até" type="date" value={filtros.ate ?? ""} min={filtros.de} onChange={(event) => muda("ate", event.target.value)} />
      <SelectField label="Especialidade" value={filtros.especialidade ?? ""} onChange={(event) => muda("especialidade", event.target.value)} options={[{ value: "", label: "Todas as especialidades" }, ...especialidades.map((nome) => ({ value: nome, label: nome }))]} />
      <SelectField label="Fonte dos dados" value={filtros.fonte ?? "todas"} onChange={(event) => muda("fonte", event.target.value)} options={fontes} />
      <Button variant="ghost" disabled={!temFiltro} onClick={() => setFiltros({ fonte: "todas" })} className="h-10">Limpar filtros</Button>
      {dados && <p className="text-xs text-muted-foreground sm:col-span-2 lg:col-span-5" aria-live="polite">
        {dados.totais.total} consultas no período {dados.periodo.de ? `de ${dados.periodo.de.split("-").reverse().join("/")} a ${dados.periodo.ate?.split("-").reverse().join("/")}` : "selecionado"} · {dados.totais.realizadas} realizadas · {dados.totais.faltas} faltas · {dados.totais.canceladas} canceladas
      </p>}
    </section>

    {indicadores.isError && <div className="mb-6"><EmptyHint>{mensagemErro(indicadores.error)}</EmptyHint></div>}
    {indicadores.isPending && <div className="mb-6"><EmptyHint>Carregando indicadores...</EmptyHint></div>}

    {dados && <>
      {/* Indicadores */}
      <div className="mb-6 grid gap-3 sm:grid-cols-2 md:gap-4 xl:grid-cols-3">
        {dados.indicadores.map((item) => <IndicatorCard key={item.chave} item={item} />)}
      </div>

      {dados.alertas.length > 0 && <section aria-label="Alertas" className="mb-6 space-y-2">
        {dados.alertas.map((alerta) => <p key={`${alerta.tipo}-${alerta.especialidade}`} role="alert" className="flex items-start gap-3 rounded-xl bg-destructive-soft px-4 py-3 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" /><span><b className="font-semibold">Atenção:</b> {alerta.mensagem}</span>
        </p>)}
      </section>}

      {/* Gráficos */}
      <div className="mb-6 grid gap-4 lg:grid-cols-2">
        <Section title="Absenteísmo por mês (%)">
          {dados.porMes.length ? <MonthlyChart data={dados.porMes.map((item) => ({ mes: mesCurto(item.mes), absenteismo: item.absenteismo }))} /> : <EmptyHint>Sem consultas no período.</EmptyHint>}
        </Section>
        <Section title="Absenteísmo por antecedência do agendamento (%)">
          {dados.porAntecedencia.length ? <BarsChart data={dados.porAntecedencia.map((item) => ({ nome: item.faixa, absenteismo: item.absenteismo }))} /> : <EmptyHint>Sem consultas no período.</EmptyHint>}
        </Section>
        <Section title="Absenteísmo por especialidade (%)" className="lg:col-span-2">
          {dados.porEspecialidade.length ? <SpecialtyChart data={dados.porEspecialidade.map((item) => ({ nome: item.especialidade, absenteismo: item.absenteismo, total: item.total }))} /> : <EmptyHint>Sem consultas no período.</EmptyHint>}
        </Section>
      </div>
    </>}

    <DataQualitySection isAdmin={isAdmin} />
    <SensorsSection />
  </>;
}

function IndicatorCard({ item }: { item: Indicador }) {
  return (
    <article className="surface flex flex-col p-4 md:p-6">
      <div className="flex items-start justify-between gap-3">
        <h3 className="text-sm font-semibold leading-5">{item.nome}</h3>
        {item.meta && <span className="shrink-0 rounded-full bg-accent px-2 py-0.5 text-[11px] font-medium">Meta {item.meta}</span>}
      </div>
      <p className={`mt-2 text-[32px] font-bold leading-10 ${item.valor == null ? "text-muted-foreground" : ""}`}>{valorIndicador(item)}</p>
      <p className="mt-1 font-mono text-[11px] leading-4 text-muted-foreground"><span className="sr-only">Fórmula: </span>{item.formula}</p>
      <p className="mt-3 text-[13px] leading-5 text-muted-foreground">{item.interpretacao}</p>
    </article>
  );
}

/* ---------- Gráficos (recharts via wrapper do shadcn) ---------- */

const graficoConfig = {
  absenteismo: { label: "Absenteísmo", color: "var(--primary)" },
} satisfies ChartConfig;

function MonthlyChart({ data }: { data: { mes: string; absenteismo: number | null }[] }) {
  return (
    <ChartContainer config={graficoConfig} className="aspect-auto h-64 w-full" role="img" aria-label="Gráfico de linhas do absenteísmo por mês">
      <LineChart data={data} margin={{ left: -16, right: 8, top: 8 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="mes" tickLine={false} axisLine={false} fontSize={12} />
        <YAxis tickLine={false} axisLine={false} fontSize={12} unit="%" />
        <ChartTooltip content={<ChartTooltipContent />} />
        <Line dataKey="absenteismo" type="monotone" stroke="var(--color-absenteismo)" strokeWidth={2} dot={{ r: 3 }} connectNulls />
      </LineChart>
    </ChartContainer>
  );
}

function BarsChart({ data }: { data: { nome: string; absenteismo: number | null }[] }) {
  return (
    <ChartContainer config={graficoConfig} className="aspect-auto h-64 w-full" role="img" aria-label="Gráfico de barras do absenteísmo por antecedência do agendamento">
      <BarChart data={data} margin={{ left: -16, right: 8, top: 8 }}>
        <CartesianGrid vertical={false} />
        <XAxis dataKey="nome" tickLine={false} axisLine={false} fontSize={12} />
        <YAxis tickLine={false} axisLine={false} fontSize={12} unit="%" />
        <ChartTooltip content={<ChartTooltipContent />} />
        <Bar dataKey="absenteismo" fill="var(--color-absenteismo)" radius={[4, 4, 0, 0]} />
      </BarChart>
    </ChartContainer>
  );
}

function SpecialtyChart({ data }: { data: { nome: string; absenteismo: number | null; total: number }[] }) {
  return (
    <ChartContainer config={graficoConfig} className="aspect-auto w-full" style={{ height: Math.max(160, data.length * 34 + 40) }} role="img" aria-label="Gráfico de barras horizontais do absenteísmo por especialidade">
      <BarChart data={data} layout="vertical" margin={{ left: 8, right: 48 }}>
        <CartesianGrid horizontal={false} />
        <XAxis type="number" tickLine={false} axisLine={false} fontSize={12} unit="%" />
        <YAxis type="category" dataKey="nome" tickLine={false} axisLine={false} fontSize={12} width={130} />
        <ChartTooltip content={<ChartTooltipContent />} />
        <Bar dataKey="absenteismo" fill="var(--color-absenteismo)" radius={[0, 4, 4, 0]}>
          <LabelList dataKey="absenteismo" position="right" fontSize={12} className="fill-foreground" formatter={(value: number | null) => (value == null ? "" : `${numero(value)}%`)} />
        </Bar>
      </BarChart>
    </ChartContainer>
  );
}

/* ---------- Qualidade dos dados e importação ---------- */

function LoteStatus({ status }: { status: LoteImportacao["status"] }) {
  const tone = status === "Concluído" ? "status-success" : status === "Falhou" ? "status-danger" : "status-info";
  return <span className={`status ${tone}`}><span className="size-2 shrink-0 rounded-full bg-current" />{status}</span>;
}

function DataQualitySection({ isAdmin }: { isAdmin: boolean }) {
  const qualidade = useQuery({ queryKey: ["dados", "qualidade"], queryFn: dadosApi.qualidade });
  const lotes = useQuery({ queryKey: ["dados", "importacoes"], queryFn: dadosApi.importacoes });
  const [loteAberto, setLoteAberto] = useState<string | null>(null);
  const q = qualidade.data;

  return (
    <section aria-labelledby="qualidade-titulo" className="mb-6">
      <h2 id="qualidade-titulo" className="mb-3 flex items-center gap-2 text-lg font-bold"><Database className="size-5" />Qualidade dos dados</h2>
      {qualidade.isError && <EmptyHint>{mensagemErro(qualidade.error)}</EmptyHint>}
      {q && <div className="grid gap-4 lg:grid-cols-2">
        <Section title="Resumo das importações">
          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4 lg:grid-cols-2 xl:grid-cols-4">
            <Metric label="Linhas lidas" value={numero(q.linhasLidas, 0)} />
            <Metric label="Aceitas" value={numero(q.aceitas, 0)} />
            <Metric label="Rejeitadas" value={numero(q.rejeitadas, 0)} />
            <Metric label="Taxa de rejeição" value={porcento(q.taxaRejeicao)} />
          </dl>
          <h3 className="eyebrow mb-2 mt-5">Completude dos campos opcionais</h3>
          <ul className="space-y-2.5">
            {Object.entries(q.completude).map(([campo, valor]) => <li key={campo}>
              <div className="flex justify-between text-[13px]"><span>{completudeRotulos[campo] ?? campo}</span><b className="font-semibold">{porcento(valor)}</b></div>
              <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-accent" aria-hidden><div className="h-full rounded-full bg-success" style={{ width: `${valor ?? 0}%` }} /></div>
            </li>)}
          </ul>
          <p className="mt-4 text-xs text-muted-foreground">{numero(q.registrosArmazenados, 0)} registros tratados armazenados em {q.lotes} lote{q.lotes === 1 ? "" : "s"}.</p>
        </Section>
        <Section title="Motivos de rejeição">
          {q.porMotivo.length ? <div className="overflow-x-auto"><table className="data-table">
            <thead><tr><th scope="col">Motivo</th><th scope="col" className="text-right">Linhas</th></tr></thead>
            <tbody>{q.porMotivo.map((item) => <tr key={item.motivo}><td>{item.descricao}<small className="font-mono">{item.motivo}</small></td><td className="text-right font-semibold">{item.quantidade}</td></tr>)}</tbody>
          </table></div> : <EmptyHint>Nenhuma linha rejeitada.</EmptyHint>}
        </Section>
      </div>}

      <div className="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <Section title="Lotes importados">
          {lotes.isError && <EmptyHint>{mensagemErro(lotes.error)}</EmptyHint>}
          {lotes.data && (lotes.data.length ? <ul className="space-y-2">
            {lotes.data.map((lote) => <li key={lote.id}>
              <button type="button" onClick={() => setLoteAberto(lote.id)} className="grid w-full gap-2 rounded-lg bg-soft px-4 py-3 text-left transition hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center" aria-label={`Ver rejeições do lote ${lote.arquivo}`}>
                <span className="min-w-0"><b className="block truncate text-sm font-semibold">{lote.arquivo}</b><span className="text-xs text-muted-foreground">{dataHora(lote.createdAt)} · {lote.linhasLidas} lidas · {lote.aceitas} aceitas · {lote.rejeitadas} rejeitadas</span></span>
                <LoteStatus status={lote.status} />
              </button>
            </li>)}
          </ul> : <EmptyHint>Nenhuma importação feita ainda.</EmptyHint>)}
        </Section>
        {isAdmin && <ImportForm />}
      </div>

      <LoteModal id={loteAberto} onClose={() => setLoteAberto(null)} />
    </section>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return <div className="rounded-lg bg-soft px-3 py-2"><dt className="text-[11px] text-muted-foreground">{label}</dt><dd className="text-lg font-bold">{value}</dd></div>;
}

function LoteModal({ id, onClose }: { id: string | null; onClose: () => void }) {
  const detalhe = useQuery({ queryKey: ["dados", "importacoes", id], queryFn: () => dadosApi.importacao(id!), enabled: Boolean(id) });
  const lote = detalhe.data;
  return (
    <Modal open={Boolean(id)} onClose={onClose} title={lote ? lote.arquivo : "Lote importado"} {...(lote && { description: `${lote.aceitas} linhas aceitas e ${lote.rejeitadas} rejeitadas de ${lote.linhasLidas} lidas.` })}>
      {detalhe.isPending && <EmptyHint>Carregando...</EmptyHint>}
      {detalhe.isError && <EmptyHint>{mensagemErro(detalhe.error)}</EmptyHint>}
      {lote && <>
        {lote.erro && <p className="mb-3 rounded-lg bg-destructive-soft px-3 py-2 text-sm text-destructive">{lote.erro}</p>}
        {lote.rejeicoes.length ? <div className="overflow-x-auto"><table className="data-table">
          <thead><tr><th scope="col">Linha</th><th scope="col">Registro</th><th scope="col">Motivos</th></tr></thead>
          <tbody>{lote.rejeicoes.map((item) => <tr key={`${item.linha}-${item.idRegistro}`}>
            <td>{item.linha}</td>
            <td className="whitespace-nowrap font-mono">{item.idRegistro || "—"}</td>
            <td>{item.motivos.map((motivo) => <span key={motivo} className="block">{lote.descricaoMotivos[motivo] ?? motivo}</span>)}</td>
          </tr>)}</tbody>
        </table></div> : <EmptyHint>Nenhuma linha rejeitada neste lote.</EmptyHint>}
      </>}
    </Modal>
  );
}

function ImportForm() {
  const queryClient = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [enviando, setEnviando] = useState(false);
  const [resultado, setResultado] = useState<{ tipo: "ok" | "erro"; texto: ReactNode } | null>(null);

  const enviar = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const formEl = event.currentTarget;
    const form = new FormData(formEl);
    const arquivo = inputRef.current?.files?.[0];
    if (!arquivo) return;
    setEnviando(true);
    setResultado(null);
    try {
      const conteudo = await arquivo.text();
      const lote = await dadosApi.importar(arquivo.name, conteudo, String(form.get("origem") ?? "").trim() || undefined);
      setResultado({ tipo: lote.status === "Falhou" ? "erro" : "ok", texto: lote.status === "Falhou" ? `A importação falhou: ${lote.erro || "erro desconhecido"}.` : <><b>{lote.aceitas}</b> linhas aceitas e <b>{lote.rejeitadas}</b> rejeitadas de {lote.linhasLidas} lidas.</> });
      toast.success("Arquivo importado");
      formEl.reset();
      void queryClient.invalidateQueries({ predicate: (query) => ["indicadores", "dados"].includes(String(query.queryKey[0])) });
    } catch (error) {
      const texto = error instanceof ApiError && error.status === 409 ? `Este arquivo já foi importado. ${error.message}` : mensagemErro(error);
      setResultado({ tipo: "erro", texto });
    } finally {
      setEnviando(false);
    }
  };

  return (
    <Section title="Importar histórico (CSV)">
      <form onSubmit={(event) => void enviar(event)} className="grid gap-3">
        <label className="grid gap-1.5 text-xs font-medium text-muted-foreground md:text-[13px] md:font-semibold md:text-foreground">Arquivo CSV
          <input ref={inputRef} name="arquivo" type="file" accept=".csv,text/csv" required className="block w-full rounded-lg bg-card text-sm font-normal text-foreground shadow-[0_1px_2px_rgb(0_0_0/6%)] ring-1 ring-border/60 file:mr-3 file:h-10 file:rounded-l-lg file:border-0 file:bg-accent file:px-3 file:text-sm file:font-semibold" />
        </label>
        <Field label="Origem (opcional)" name="origem" placeholder="Ex.: planilha da recepção" />
        <p className="text-xs text-muted-foreground">O arquivo é lido no navegador e enviado à API, que valida cada linha e descarta as inválidas com o motivo.</p>
        <Button type="submit" disabled={enviando}><FileUp />{enviando ? "Importando..." : "Importar"}</Button>
        {resultado && <p role="status" className={`rounded-lg px-3 py-2 text-sm ${resultado.tipo === "ok" ? "bg-success-soft text-success-strong" : "bg-destructive-soft text-destructive"}`}>{resultado.texto}</p>}
      </form>
    </Section>
  );
}

/* ---------- Telemetria (IoT) ---------- */

function SensorsSection() {
  const telemetria = useQuery({ queryKey: ["telemetria", 24], queryFn: () => dadosApi.telemetria(24), refetchInterval: 60_000 });
  return (
    <section aria-labelledby="sensores-titulo">
      <h2 id="sensores-titulo" className="mb-3 flex items-center gap-2 text-lg font-bold"><Gauge className="size-5" />Sensores da clínica<span className="text-xs font-normal text-muted-foreground">últimas {telemetria.data?.janelaHoras ?? 24} h</span></h2>
      {telemetria.isError && <EmptyHint>{mensagemErro(telemetria.error)}</EmptyHint>}
      {telemetria.isPending && <EmptyHint>Carregando sensores...</EmptyHint>}
      {telemetria.data && (telemetria.data.sensores.length ? <div className="grid gap-3 sm:grid-cols-2 md:gap-4 xl:grid-cols-4">
        {telemetria.data.sensores.map((sensor) => <SensorCard key={`${sensor.dispositivo}-${sensor.tipo}`} sensor={sensor} />)}
      </div> : <EmptyHint>Nenhuma leitura de sensor recebida nas últimas {telemetria.data.janelaHoras} horas.</EmptyHint>)}
    </section>
  );
}

function SensorCard({ sensor }: { sensor: ResumoSensor }) {
  const fora = sensor.situacao === "Fora do limite";
  const valor = (value: number | null) => (value == null ? "—" : `${numero(value)} ${sensor.unidade}`);
  return (
    <article className={`surface flex flex-col p-4 md:p-5 ${fora ? "ring-2 ring-destructive/60" : ""}`}>
      <div className="flex items-start justify-between gap-2">
        <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-soft [&>svg]:size-4"><Thermometer /></span>
        <span className={`status ${fora ? "status-danger" : "status-success"}`}>{fora ? <CircleAlert className="size-3.5" /> : <span className="size-2 shrink-0 rounded-full bg-current" />}{sensor.situacao}</span>
      </div>
      <h3 className="mt-3 text-sm font-semibold leading-5">{sensor.nome}</h3>
      <p className="text-xs text-muted-foreground">{sensor.dispositivo}</p>
      <p className={`mt-2 text-[28px] font-bold leading-9 ${fora ? "text-destructive" : ""}`}>{valor(sensor.ultimoValor)}</p>
      <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
        <dt className="text-muted-foreground">Faixa ideal</dt><dd className="text-right font-medium">{numero(sensor.faixa.min)} a {numero(sensor.faixa.max)} {sensor.unidade}</dd>
        <dt className="text-muted-foreground">Conformidade</dt><dd className="text-right font-medium">{porcento(sensor.conformidade)}</dd>
        <dt className="text-muted-foreground">Mín. / máx.</dt><dd className="text-right font-medium">{sensor.minimo == null ? "—" : numero(sensor.minimo)} / {sensor.maximo == null ? "—" : numero(sensor.maximo)}</dd>
        <dt className="text-muted-foreground">Leituras</dt><dd className="text-right font-medium">{sensor.leituras}</dd>
      </dl>
      <p className="mt-3 text-[11px] text-muted-foreground">Última leitura: {dataHora(sensor.ultimaLeitura)}</p>
    </article>
  );
}
