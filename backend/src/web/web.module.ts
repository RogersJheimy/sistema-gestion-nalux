import { Module } from '@nestjs/common';
import { ImagenesWebService } from './imagenes-web.service';
import { WebController, WebPublicoController } from './web.controller';
import { WebPublicoService } from './web-publico.service';
import { WebService } from './web.service';

/** Web institucional y catálogo (H12): administración (web.administrar) y lectura pública. */
@Module({
  controllers: [WebController, WebPublicoController],
  providers: [WebService, WebPublicoService, ImagenesWebService],
})
export class WebModule {}
