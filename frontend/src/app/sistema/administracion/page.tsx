"use client";

import Link from "next/link";
import { SinAcceso } from "@/components/sistema/SinAcceso";
import { useSesion } from "@/components/sistema/SesionProvider";
import { EncabezadoPagina } from "@/components/ui/EncabezadoPagina";

type Seccion = { href: string; titulo: string; descripcion: string; permisos: string[] };

const SECCIONES: Seccion[] = [
  {
    href: "/sistema/administracion/usuarios",
    titulo: "Usuarios",
    descripcion: "Crear usuarios, marcar sus permisos y sucursales, restablecer contraseñas y desactivarlos.",
    permisos: ["usuarios.administrar"],
  },
  {
    href: "/sistema/administracion/plantillas",
    titulo: "Plantillas de rol",
    descripcion: "Conjuntos de casillas que se premarcan al crear un usuario (Vendedor, Clínico…).",
    permisos: ["usuarios.administrar"],
  },
  {
    href: "/sistema/administracion/sucursales",
    titulo: "Sucursales y campañas",
    descripcion: "Locales de la óptica y campañas con fechas. Las campañas terminadas dejan de elegirse.",
    permisos: ["sucursales.administrar"],
  },
  {
    href: "/sistema/administracion/configuracion",
    titulo: "Configuración de la óptica",
    descripcion: "Nombre, logo, datos de contacto y forma de los nombres de usuario.",
    permisos: ["configuracion.administrar"],
  },
  {
    href: "/sistema/administracion/medios-pago",
    titulo: "Medios de pago",
    descripcion: "Formas de cobro que se eligen al registrar un pago (efectivo, QR…). Se desactivan, no se borran.",
    permisos: ["ventas.administrar"],
  },
  {
    href: "/sistema/administracion/etapas-orden",
    titulo: "Etapas de la orden",
    descripcion: "Etapas por las que pasa una orden de trabajo, en orden. Se desactivan, no se borran.",
    permisos: ["ventas.administrar"],
  },
  {
    href: "/sistema/administracion/tipos-egreso",
    titulo: "Tipos de egreso",
    descripcion: "Conceptos de los egresos de caja (gastos menores, insumos…). Se desactivan, no se borran.",
    permisos: ["caja.administrar"],
  },
  {
    href: "/sistema/administracion/auditoria",
    titulo: "Auditoría",
    descripcion: "Quién hizo qué y cuándo: ingresos, cambios de datos, permisos y exportaciones.",
    permisos: ["auditoria.ver"],
  },
];

/** Inicio de Administración: solo las secciones que el usuario puede usar. */
export default function AdministracionPage() {
  const { puede } = useSesion();
  const visibles = SECCIONES.filter((s) => puede(...s.permisos));
  if (visibles.length === 0) return <SinAcceso seccion="Administración" />;

  return (
    <>
      <EncabezadoPagina
        titulo="Administración"
        editorial
        migas={[{ texto: "Inicio", href: "/sistema" }, { texto: "Administración" }]}
        descripcion="Usuarios, permisos, sucursales y configuración de tu óptica."
      />
      <div className="grilla-secciones">
        {visibles.map((s) => (
          <Link key={s.href} href={s.href} className="tarjeta tarjeta-seccion">
            <strong>{s.titulo}</strong>
            <span className="texto-suave">{s.descripcion}</span>
          </Link>
        ))}
      </div>
    </>
  );
}
