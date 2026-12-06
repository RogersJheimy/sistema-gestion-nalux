import Link from "next/link";
import { notFound } from "next/navigation";
import { buscarModulo, MODULOS } from "@/lib/modulos";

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
      <div>
        <h1>{datos.nombre}</h1>
        <p className="texto-suave" style={{ margin: "6px 0 0" }}>
          {datos.descripcion}
        </p>
      </div>
      <div className="tarjeta" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <strong>Módulo en preparación</strong>
        <p className="texto-suave" style={{ margin: 0 }}>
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
