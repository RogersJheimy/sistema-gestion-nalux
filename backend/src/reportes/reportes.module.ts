import { Module } from '@nestjs/common';
import { InicioController, ReportesController } from './reportes.controller';
import { ReportesService } from './reportes.service';

/** Inicio en tiempo real y reportes (H10). Sin tablas propias: agrega ventas, pagos, caja, pacientes y stock. */
@Module({
  controllers: [InicioController, ReportesController],
  providers: [ReportesService],
})
export class ReportesModule {}
