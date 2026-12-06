import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { AppModule } from "./app.module";

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.setGlobalPrefix("api");
  app.enableCors({ origin: process.env.WEB_ORIGIN ?? "http://localhost:3000" });
  const puerto = Number(process.env.PORT ?? 4000);
  await app.listen(puerto);
  console.log(`API NALUX escuchando en http://localhost:${puerto}/api`);
}

void bootstrap();
