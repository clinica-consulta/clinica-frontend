import { createFileRoute } from "@tanstack/react-router";
import { AdminIndicatorsPage } from "@/components/indicators-page";

const title = "Indicadores e dados — Gestão de Consultas";
const description = "Acompanhe o absenteísmo, os cancelamentos, a qualidade dos dados importados e os sensores da clínica.";

export const Route = createFileRoute("/administrador/indicadores")({
  head: () => ({ meta: [{ title }, { name: "description", content: description }, { property: "og:title", content: title }, { property: "og:description", content: description }, { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" }] }),
  component: AdminIndicatorsPage,
});
