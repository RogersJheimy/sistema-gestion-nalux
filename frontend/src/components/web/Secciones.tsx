import Image from "next/image";
import { urlImagen, type ContenidoWeb, type PromocionPublica } from "@/lib/web";
import { Aparecer } from "./Aparecer";
import { CuentaRegresiva } from "./CuentaRegresiva";
import { IconoServicio } from "./IconoServicio";
import { MapaDiferido } from "./MapaDiferido";
import { Marcador } from "./Marcador";

export function Encabezado({ antetitulo, titulo, texto, id, oscuro = false }: {
  antetitulo: string;
  titulo: React.ReactNode;
  texto?: React.ReactNode;
  id: string;
  oscuro?: boolean;
}) {
  return (
    <Aparecer className={`w-encabezado${oscuro ? " w-encabezado-oscuro" : ""}`}>
      <div>
        <p className="w-antetitulo">
          <span className="w-linea-dorada" aria-hidden="true" />
          {antetitulo}
        </p>
        <h2 id={id} className="w-titulo-seccion">
          {titulo}
        </h2>
      </div>
      {texto && <p className="w-texto-seccion">{texto}</p>}
    </Aparecer>
  );
}

export function Servicios({ servicios }: { servicios: ContenidoWeb["servicios"] }) {
  return (
    <section className="w-seccion w-seccion-papel" id="servicios" aria-labelledby="w-servicios-titulo">
      <div className="w-contenedor">
        <Encabezado antetitulo="Servicios" titulo="Cuidamos cada detalle" id="w-servicios-titulo" />
        {servicios.length === 0 ? (
          <p className="w-marcador">[Servicios de la óptica · se agregan desde el sistema]</p>
        ) : (
          <ul className="w-servicios">
            {servicios.map((s, i) => (
              <Aparecer key={`${s.titulo}-${i}`} como="li" className="w-servicio" retraso={i * 70}>
                <span className="w-servicio-icono">
                  <IconoServicio icono={s.icono} />
                </span>
                <span className="w-servicio-numero" aria-hidden="true">
                  {String(i + 1).padStart(2, "0")}
                </span>
                <h3 className="w-servicio-titulo">{s.titulo}</h3>
                {s.texto && <p className="w-servicio-texto">{s.texto}</p>}
              </Aparecer>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

const fecha = (f: string) =>
  new Intl.DateTimeFormat("es-BO", { day: "numeric", month: "long", timeZone: "UTC" }).format(new Date(`${f}T12:00:00Z`));

export function Promociones({ promociones }: { promociones: PromocionPublica[] }) {
  if (promociones.length === 0) return null;
  return (
    <section className="w-seccion w-seccion-negra" id="promociones" aria-labelledby="w-promociones-titulo">
      <div className="w-contenedor">
        <Encabezado antetitulo="Promociones" titulo="Por tiempo limitado" id="w-promociones-titulo" oscuro />
        <div className="w-promociones">
          {promociones.map((p, i) => (
            <Aparecer key={p.id} como="article" className={`w-promocion${p.imagenId ? " w-promocion-con-imagen" : ""}`} retraso={i * 80}>
              {p.imagenId && (
                <div className="w-promocion-imagen">
                  <Image src={urlImagen(p.imagenId)} alt="" fill sizes="(max-width: 899px) 100vw, 40vw" />
                </div>
              )}
              <div className="w-promocion-cuerpo">
                <p className="w-promocion-vigencia">Hasta el {fecha(p.vigenteHasta)}</p>
                <h3 className="w-promocion-titulo">{p.titulo}</h3>
                {p.descripcion && <p className="w-promocion-texto">{p.descripcion}</p>}
                {p.condiciones && <p className="w-promocion-condiciones">{p.condiciones}</p>}
                {p.mostrarCuentaRegresiva && <CuentaRegresiva hasta={p.vigenteHasta} />}
              </div>
            </Aparecer>
          ))}
        </div>
      </div>
    </section>
  );
}

export function Nosotros({ nosotros, nombre }: { nosotros: ContenidoWeb["nosotros"]; nombre: string }) {
  return (
    <section className="w-seccion w-seccion-clara" id="nosotros" aria-labelledby="w-nosotros-titulo">
      <div className="w-contenedor w-nosotros">
        <Aparecer className="w-nosotros-imagen">
          {nosotros.imagenId ? (
            <Image src={urlImagen(nosotros.imagenId)} alt="" fill sizes="(max-width: 899px) 100vw, 45vw" />
          ) : (
            <span className="w-marcador">[Foto de la óptica · se sube desde el sistema]</span>
          )}
        </Aparecer>
        <div>
          <Encabezado antetitulo="Nosotros" titulo={<Marcador valor={nosotros.titulo ?? nombre} texto="Título" />} id="w-nosotros-titulo" />
          <Aparecer className="w-nosotros-texto">
            <Marcador valor={nosotros.texto} texto="Historia y valores de la óptica · se escriben desde el sistema" />
          </Aparecer>
        </div>
      </div>
    </section>
  );
}

export function Ubicacion({ contenido, whatsapp }: { contenido: ContenidoWeb; whatsapp: string | null }) {
  const { contacto, horarios, mapa } = contenido;
  return (
    <section className="w-seccion w-seccion-papel" id="ubicacion" aria-labelledby="w-ubicacion-titulo">
      <div className="w-contenedor">
        <Encabezado antetitulo="Ubicación" titulo="Visítanos" id="w-ubicacion-titulo" />
        <div className="w-ubicacion">
          <Aparecer className="w-ubicacion-datos">
            <dl>
              <div>
                <dt>Dirección</dt>
                <dd>
                  <Marcador valor={contacto.direccion} texto="Dirección" />
                  {contacto.referencia && <span className="w-dato-suave">{contacto.referencia}</span>}
                </dd>
              </div>
              <div>
                <dt>Horarios</dt>
                <dd>
                  {horarios.length === 0 ? (
                    <Marcador valor={null} texto="Horario de atención" />
                  ) : (
                    <ul className="w-horarios">
                      {horarios.map((h, i) => (
                        <li key={i}>
                          <span>{h.dias}</span>
                          <span>{h.horas}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </dd>
              </div>
              {(contacto.telefono || contacto.correo) && (
                <div>
                  <dt>Contacto</dt>
                  <dd>
                    {contacto.telefono && <a href={`tel:${contacto.telefono.replace(/[^\d+]/g, "")}`}>{contacto.telefono}</a>}
                    {contacto.correo && <a href={`mailto:${contacto.correo}`}>{contacto.correo}</a>}
                  </dd>
                </div>
              )}
            </dl>
            {whatsapp && (
              <a href={whatsapp} className="w-boton w-boton-tinta" target="_blank" rel="noopener noreferrer">
                Escríbenos por WhatsApp
              </a>
            )}
          </Aparecer>
          <Aparecer className="w-ubicacion-mapa" retraso={80}>
            <MapaDiferido src={mapa.incrustado} enlace={mapa.enlace} />
          </Aparecer>
        </div>
      </div>
    </section>
  );
}
