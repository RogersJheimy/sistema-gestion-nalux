import { Module } from '@nestjs/common';
import { CotizadorModule } from '../cotizador/cotizador.module';
import { EtapasOrdenService } from './etapas.service';
import { MediosPagoService } from './medios-pago.service';
import { EtapasOrdenController, OrdenesController } from './ordenes.controller';
import { OrdenesService } from './ordenes.service';
import { MediosPagoController, VentasController } from './ventas.controller';
import { VentasService } from './ventas.service';

/** Ventas, pagos y órdenes de trabajo (H8). Usa el cotizador para el precio de los cristales. */
@Module({
  imports: [CotizadorModule],
  controllers: [VentasController, MediosPagoController, OrdenesController, EtapasOrdenController],
  providers: [VentasService, MediosPagoService, OrdenesService, EtapasOrdenService],
})
export class VentasModule {}
