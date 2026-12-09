import Link from "next/link";
import { notFound } from "next/navigation";
import { buscarModulo, MODULOS } from "@/lib/modulos";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";

export function generateStaticParams() {
  return MODULOS.filter((m) => !m.disponible).map((m) => ({ modulo: m.slug }));
}

/** Pantalla provisional para los módulos que todavía no tienen contenido. */
export default async function ModuloEnPreparacion({
  params,
}: {
  params: Promise<{ modulo: string }>;
}) {
  const { modulo } = await params;
  const datos = buscarModulo(modulo);
  if (!datos) notFound();

  return (
    <>
      <EncabezadoPagina
        titulo={datos.nombre}
        editorial
        migas={[{ texto: "Inicio", href: "/sistema" }, { texto: datos.nombre }]}
        descripcion={datos.descripcion}
      />
      <div className="tarjeta" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <strong>Módulo en preparación</strong>
        <p className="texto-suave m-0">
          Se construirá cuando NALUX confirme los campos, cálculos, estados y reportes de este
          proceso.
        </p>
        <Link href="/sistema" className="btn btn-principal" style={{ alignSelf: "flex-start" }}>
          Volver al inicio
        </Link>
      </div>
    </>
  );
}
