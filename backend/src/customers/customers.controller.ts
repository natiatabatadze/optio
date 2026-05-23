import { Controller, Get, Post, Param, Body, Logger } from '@nestjs/common'
import { CustomersService } from './customers.service'
import { EventsService } from '../events/events.service'
import { SegmentsService } from '../segments/segments.service'
import { SegmentsRepository } from '../segments/segments.repository'
import { BatchService } from '../batch/batch.service'

@Controller('customers')
export class CustomersController {
  private readonly logger = new Logger(CustomersController.name)

  constructor(
    private customersService: CustomersService,
    private eventsService: EventsService,
    private segmentsService: SegmentsService,
    private segmentsRepo: SegmentsRepository,
    private batchService: BatchService,
  ) {}

  @Get()
  findAll() {
    return this.customersService.findAll()
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.customersService.findOne(id)
  }

  @Post()
  create(@Body() body: any) {
    return this.customersService.create(body)
  }

  @Post('clear-all')
  async clearAll() {
    await Promise.all([
      this.customersService.clearAll(),
      this.segmentsRepo.clearAll(),
    ])
    return { ok: true, message: 'All customers and segment data cleared' }
  }

  @Post('seed')
  async seed() {
    const customers = await this.customersService.seed()
    const ids = customers.map((c: any) => c.id)
    await this.segmentsService.recalculateAll()
    return { count: customers.length, message: 'Seeded and recalculated' }
  }

  @Post('update-bulk')
  async updateBulk() {
    const ids = await this.customersService.updateBulk(600)
    if (!ids.length) return { count: 0, message: 'No customers found. Seed first.' }
    this.logger.log(`📥 Enqueuing ${ids.length} customer updates into batch (debounce window starts)`)
    await this.batchService.enqueueCustomerUpdates(ids, ['lastTransactionDate', 'totalSpent', 'transactionCount'])
    this.logger.log(`All ${ids.length} IDs in Redis set — waiting for debounce to close`)
    return { count: ids.length, message: `${ids.length} updates enqueued — batch processes after 3s debounce` }
  }

  @Post('simulate-bulk')
  async simulateBulk() {
    const ids = await this.customersService.simulateBulk(1000)
    await this.segmentsService.recalculateAll()
    return { count: ids.length, message: `${ids.length} customers added and segments recalculated` }
  }

  @Post('simulate-20k')
  async simulate20k() {
    this.logger.log('🚀 Starting 20K customer import...')
    const t0 = Date.now()
    const ids = await this.customersService.simulateBulk(20000)
    this.logger.log(`Inserted ${ids.length} customers in ${Date.now() - t0}ms — starting recalculation`)
    await this.segmentsService.recalculateAll()
    return { count: ids.length, message: `${ids.length} customers added and segments recalculated` }
  }

  @Post('update-20k')
  async update20k() {
    this.logger.log('🚀 Starting 20K customer update...')
    const t0 = Date.now()
    const ids = await this.customersService.updateBulk(20000)
    if (!ids.length) return { count: 0, message: 'No customers found. Seed first.' }
    this.logger.log(`Updated ${ids.length} customers in ${Date.now() - t0}ms — enqueuing into batch`)
    await this.batchService.enqueueCustomerUpdates(ids, ['lastTransactionDate', 'totalSpent', 'transactionCount'])
    this.logger.log(`📥 ${ids.length} IDs in Redis set — waiting for debounce to close`)
    return { count: ids.length, message: `${ids.length} updates enqueued — batch processes after 3s debounce` }
  }

  @Post('simulate')
  async simulateRandom() {
    const customers = await this.customersService.findAll()
    if (!customers.length) return { error: 'No customers found. Seed first.' }
    const idx = Math.floor(Math.random() * customers.length)
    const customer = customers[idx] as any
    const amount = Math.floor(Math.random() * 2500) + 500
    await this.customersService.simulateTransaction(customer.id, amount)
    await this.segmentsService.recalculateAll()
    return { customerId: customer.id, customerName: customer.name, amount }
  }

  @Post(':id/transaction')
  async addTransaction(
    @Param('id') id: string,
    @Body() body: { amount?: number },
  ) {
    const customer = await this.customersService.simulateTransaction(id, body.amount ?? 500)
    await this.eventsService.emitCustomerUpdated(id)
    return customer
  }

  @Post(':id/profile')
  async updateProfile(@Param('id') id: string, @Body() body: any) {
    const customer = await this.customersService.update(id, body)
    await this.eventsService.emitCustomerUpdated(id)
    return customer
  }
}
