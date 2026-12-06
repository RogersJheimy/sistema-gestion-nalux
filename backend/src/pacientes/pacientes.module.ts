import { Module } from '@nestjs/common';
import { PacientesController } from './pacientes.controller';
import { PacientesService } from './pacientes.service';

/** Pacientes (H3): listado, ficha, registro con aviso de duplicados, edición, desactivación y exportación. */
@Module({ controllers: [PacientesController], providers: [PacientesService] })
export class PacientesModule {}
