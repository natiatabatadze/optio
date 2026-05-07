import { NestFactory } from '@nestjs/core'
import { AppModule } from './app.module'
import { Transport } from '@nestjs/microservices'

async function bootstrap() {
  const app = await NestFactory.create(AppModule)

  app.enableCors({ origin: '*' })

  app.connectMicroservice({
    transport: Transport.RMQ,
    options: {
      urls: [process.env.RABBITMQ_URL ?? 'amqp://localhost:5672'],
      queue: 'events',
      queueOptions: { durable: true },
    },
  })

  await app.startAllMicroservices()
  await app.listen(3000)

  console.log('HTTP running on http://localhost:3000')
}

bootstrap()
