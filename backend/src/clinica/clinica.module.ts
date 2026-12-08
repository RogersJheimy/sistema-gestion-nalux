import { Module } from '@nestjs/common';
import { OrganizacionService } from '../administracion/organizacion.service';
import { AdjuntosService } from './adjuntos.service';
import { ClinicaController } from './clinica.controller';
import { ConsultasService } from './consultas.service';
import { MedidasService } from './medidas.service';
import { RecetaService } from './receta.service';

/** Consulta clínica (H6): consultas en borrador y cerradas, notas, fotos, medidas y receta. */
@Module({
  controllers: [ClinicaController],
  providers: [ConsultasService, AdjuntosService, RecetaService, MedidasService, OrganizacionService],
})
export class ClinicaModule {}
