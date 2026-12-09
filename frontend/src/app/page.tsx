import Image from "next/image";
import Link from "next/link";
import { Catalogo } from "@/components/Catalogo";
import { IconoOjo } from "@/components/IconoOjo";

/**
 * Web institucional pública.
 * Los textos entre corchetes son marcadores: NALUX los administrará desde el sistema.
 * El enlace de WhatsApp y el mapa se configurarán cuando NALUX entregue sus datos.
 */
const SERVICIOS = ["[Servicio 1]", "[Servicio 2]", "[Servicio 3]", "[Servicio 4]"];

export default function WebInstitucional() {
  return (
    <>
      <header className="web-cabecera">
        <div className="web-contenedor">
          <Link href="/" style={{ display: "flex", alignItems: "center", gap: 10, textDecoration: "none" }}>
            <Image src="/eye.webp" alt="" width={64} height={26} className="logo-sobre-negro" />
            <span className="marca" style={{ fontSize: 22, color: "var(--dorado)", letterSpacing: "0.14em" }}>
              NALUX
            </span>
          </Link>
          <nav className="web-nav" aria-label="Secciones">
            <a href="#servicios">Servicios</a>
            <a href="#catalogo">Catálogo</a>
            <a href="#promociones">Promociones</a>
            <a href="#ubicacion">Ubicación</a>
          </nav>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            <a href="#ubicacion" className="btn btn-dorado">
              WhatsApp
            </a>
            <Link href="/login" className="btn btn-borde-dorado">
              Ingresar
            </Link>
          </div>
        </div>
      </header>

      <section className="seccion seccion-negra" id="inicio">
        <div className="web-contenedor heroe">
          <div className="heroe-texto">
            <span className="etiqueta">Óptica · La Paz</span>
            <h1 className="marca">Tu visión, nuestro compromiso</h1>
            <p style={{ margin: 0, maxWidth: 520, fontSize: 17, lineHeight: 1.6, color: "var(--texto-sobre-negro)" }}>
              [Texto institucional de NALUX: quiénes son y qué ofrecen. Se editará desde el sistema.]
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
              <a href="#catalogo" className="btn btn-dorado">
                Ver catálogo
              </a>
              <a href="#ubicacion" className="btn btn-borde-dorado">
                Cómo llegar
              </a>
            </div>
          </div>
          <Image
            src="/logo.webp"
            alt="Logo NALUX Vision"
            width={380}
            height={380}
            priority
            className="logo-sobre-negro"
            style={{ maxWidth: "100%", height: "auto" }}
          />
        </div>
      </section>

      <section className="seccion seccion-marfil" id="servicios">
        <div className="web-contenedor">
          <h2 className="marca" style={{ textAlign: "center" }}>
            Servicios
          </h2>
          <div className="grilla-web">
            {SERVICIOS.map((s) => (
              <div key={s} className="tarjeta" style={{ display: "flex", flexDirection: "column", gap: 10, padding: 24 }}>
                <span className="icono-modulo" style={{ borderRadius: 999 }}>
                  <IconoOjo tamano={22} />
                </span>
                <h3 style={{ margin: 0, fontSize: 18 }}>{s}</h3>
                <p className="texto-suave" style={{ margin: 0, fontSize: 15, lineHeight: 1.55 }}>
                  Descripción breve del servicio, administrable desde el sistema.
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="seccion" id="catalogo">
        <div className="web-contenedor">
          <h2 className="marca">Catálogo</h2>
          <Catalogo />
        </div>
      </section>

      <section className="seccion seccion-negra" id="promociones">
        <div className="web-contenedor">
          <h2 className="marca" style={{ textAlign: "center", color: "var(--dorado)" }}>
            Promociones
          </h2>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(320px, 1fr))", gap: 20 }}>
            {[1, 2].map((n) => (
              <article
                key={n}
                style={{
                  border: `1px solid ${n === 1 ? "var(--dorado)" : "var(--grafito)"}`,
                  background: n === 1 ? "transparent" : "var(--carbon)",
                  borderRadius: 16,
                  padding: 32,
                  display: "flex",
                  flexDirection: "column",
                  gap: 12,
                }}
              >
                <span className="etiqueta">Vigente hasta [FECHA]</span>
                <h3 style={{ margin: 0, fontSize: 26 }}>[Título de la promoción]</h3>
                <p style={{ margin: 0, fontSize: 15, lineHeight: 1.6, color: "var(--texto-sobre-negro)" }}>
                  [Condiciones de la promoción, tal como las publique NALUX desde el sistema.]
                </p>
              </article>
            ))}
          </div>
        </div>
      </section>

      <section className="seccion seccion-marfil" id="ubicacion">
        <div className="web-contenedor" style={{ display: "flex", flexWrap: "wrap", gap: 32 }}>
          <div style={{ flex: "1 1 320px", display: "flex", flexDirection: "column", gap: 14 }}>
            <h2 className="marca m-0">
              Visítanos
            </h2>
            <p className="texto-suave" style={{ margin: 0, fontSize: 16 }}>[Dirección de la óptica]</p>
            <p className="texto-suave" style={{ margin: 0, fontSize: 16 }}>[Horario de atención]</p>
            <a href="#ubicacion" className="btn btn-principal" style={{ alignSelf: "flex-start", borderRadius: 999 }}>
              Escríbenos por WhatsApp
            </a>
          </div>
          <div
            style={{
              flex: "2 1 480px",
              minHeight: 320,
              borderRadius: 16,
              border: "1px dashed #b9b2a0",
              background: "var(--blanco)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
            className="marcador"
          >
            [Mapa de Google Maps]
          </div>
        </div>
      </section>

      <footer className="seccion-negra" style={{ color: "var(--texto-sobre-negro)" }}>
        <div
          className="web-contenedor"
          style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 16, padding: "32px 24px", fontSize: 14 }}
        >
          <span className="marca" style={{ fontSize: 18, color: "var(--dorado)", letterSpacing: "0.14em" }}>
            NALUX VISION
          </span>
          <span>Contenido administrado desde el sistema de gestión</span>
        </div>
      </footer>
    </>
  );
}
