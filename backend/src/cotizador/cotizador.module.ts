import { Module } from '@nestjs/common';
import { CargaCotizadorService } from './carga.service';
import { CotizadorController } from './cotizador.controller';
import { CotizadorService } from './cotizador.service';
import { MaterialesService } from './materiales.service';

/** Cotizador (H7): materiales de cristal, tarifas por rangos, cotización rápida y carga masiva. No toca el inventario. */
@Module({
  controllers: [CotizadorController],
  providers: [CotizadorService, MaterialesService, CargaCotizadorService],
  // Ventas (H8) usa el mismo cálculo de precio de los cristales.
  exports: [CotizadorService],
})
export class CotizadorModule {}
