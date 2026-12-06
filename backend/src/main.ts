import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { configurarApp } from './configurar-app';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  configurarApp(app);
  const puerto = Number(process.env.PORT ?? 4000);
  await app.listen(puerto);
  console.log(`API NALUX escuchando en http://localhost:${puerto}/api`);
}

void bootstrap();
