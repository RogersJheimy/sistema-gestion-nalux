import { Module } from '@nestjs/common';
import { CajaController, TiposEgresoController } from './caja.controller';
import { CajaService } from './caja.service';
import { TiposEgresoService } from './tipos-egreso.service';

/** Caja (H9): movimientos de los pagos, egresos manuales y catálogo de tipos de egreso. */
@Module({
  controllers: [CajaController, TiposEgresoController],
  providers: [CajaService, TiposEgresoService],
})
export class CajaModule {}
