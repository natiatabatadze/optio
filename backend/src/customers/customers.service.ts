import { Injectable } from '@nestjs/common'
import { InjectModel } from '@nestjs/mongoose'
import { Model } from 'mongoose'
import { Customer, CustomerDocument } from './customer.schema'

@Injectable()
export class CustomersService {
  constructor(
    @InjectModel(Customer.name) private customerModel: Model<CustomerDocument>,
  ) {}

  async findAll(): Promise<Customer[]> {
    return this.customerModel.find().lean().exec() as any
  }

  async findOne(id: string): Promise<Customer | null> {
    return this.customerModel.findOne({ id }).lean().exec() as any
  }

  async create(data: Partial<Customer>): Promise<Customer> {
    const doc = new this.customerModel(data)
    return doc.save() as any
  }

  async update(id: string, data: Partial<Customer>): Promise<Customer | null> {
    return this.customerModel
      .findOneAndUpdate({ id }, { $set: data }, { new: true })
      .lean()
      .exec() as any
  }

  async simulateTransaction(id: string, amount: number): Promise<Customer | null> {
    return this.customerModel
      .findOneAndUpdate(
        { id },
        {
          $inc: { totalSpent: amount, transactionCount: 1 },
          $set: { lastTransactionDate: new Date(), isActive: true },
        },
        { new: true },
      )
      .lean()
      .exec() as any
  }

  async updateBulk(count = 600): Promise<string[]> {
    const all = await this.customerModel.find({}, { id: 1 }).lean().exec() as any[]
    if (!all.length) return []

    const rand = (min: number, max: number) => Math.floor(Math.random() * (max - min + 1)) + min
    const shuffled = all.sort(() => Math.random() - 0.5).slice(0, Math.min(count, all.length))
    const now = new Date()

    const ops = shuffled.map((c: any) => {
      const daysAgo = rand(0, 120)
      const lastTx = new Date(now)
      lastTx.setDate(lastTx.getDate() - daysAgo)
      return {
        updateOne: {
          filter: { id: c.id },
          update: { $set: { totalSpent: rand(500, 15000), transactionCount: rand(1, 30), lastTransactionDate: lastTx, isActive: daysAgo < 90 } },
        },
      }
    })

    await this.customerModel.bulkWrite(ops)
    return shuffled.map((c: any) => c.id)
  }

  async simulateBulk(count = 1000): Promise<string[]> {
    const firstNames = ['Alex', 'Sam', 'Jordan', 'Taylor', 'Morgan', 'Casey', 'Riley', 'Quinn', 'Avery', 'Blake',
      'Charlie', 'Drew', 'Emery', 'Finley', 'Hayden', 'Jamie', 'Kendall', 'Lane', 'Micah', 'Nova']
    const lastNames = ['Smith', 'Johnson', 'Williams', 'Brown', 'Jones', 'Garcia', 'Miller', 'Davis', 'Wilson', 'Moore',
      'Taylor', 'Anderson', 'Thomas', 'Jackson', 'White', 'Harris', 'Martin', 'Thompson', 'Young', 'Lewis']

    const now = new Date()
    const rand = (min: number, max: number) => Math.floor(Math.random() * (max - min + 1)) + min
    const prefix = `bulk-${Date.now()}-`

    const docs = Array.from({ length: count }, (_, i) => {
      const first = firstNames[rand(0, firstNames.length - 1)]
      const last = lastNames[rand(0, lastNames.length - 1)]
      const daysAgo = rand(0, 120)
      const lastTxDate = new Date(now)
      lastTxDate.setDate(lastTxDate.getDate() - daysAgo)
      return {
        id: `${prefix}${i + 1}`,
        name: `${first} ${last}`,
        email: `${first.toLowerCase()}.${last.toLowerCase()}.${i}@example.com`,
        totalSpent: rand(500, 15000),
        lastTransactionDate: lastTxDate,
        transactionCount: rand(1, 30),
        isActive: daysAgo < 90,
      }
    })

    const INSERT_CHUNK = 2000
    for (let i = 0; i < docs.length; i += INSERT_CHUNK) {
      await this.customerModel.insertMany(docs.slice(i, i + INSERT_CHUNK))
    }
    return docs.map((d) => d.id)
  }

  async clearAll(): Promise<void> {
    await this.customerModel.deleteMany({})
  }

  async seed(): Promise<Customer[]> {
    await this.customerModel.deleteMany({})

    const now = new Date()
    const daysAgo = (n: number) => {
      const d = new Date(now)
      d.setDate(d.getDate() - n)
      return d
    }

    const docs = [
      { id: 'c-001', name: 'Alice Johnson', email: 'alice@example.com', totalSpent: 8500, lastTransactionDate: daysAgo(5), transactionCount: 12, isActive: true },
      { id: 'c-002', name: 'Bob Smith', email: 'bob@example.com', totalSpent: 3200, lastTransactionDate: daysAgo(15), transactionCount: 7, isActive: true },
      { id: 'c-003', name: 'Carol Williams', email: 'carol@example.com', totalSpent: 9800, lastTransactionDate: daysAgo(100), transactionCount: 20, isActive: false },
      { id: 'c-004', name: 'David Brown', email: 'david@example.com', totalSpent: 1200, lastTransactionDate: daysAgo(200), transactionCount: 3, isActive: false },
      { id: 'c-005', name: 'Emma Davis', email: 'emma@example.com', totalSpent: 6700, lastTransactionDate: daysAgo(20), transactionCount: 15, isActive: true },
      { id: 'c-006', name: 'Frank Miller', email: 'frank@example.com', totalSpent: 450, lastTransactionDate: daysAgo(95), transactionCount: 2, isActive: false },
      { id: 'c-007', name: 'Grace Wilson', email: 'grace@example.com', totalSpent: 12000, lastTransactionDate: daysAgo(110), transactionCount: 30, isActive: false },
      { id: 'c-008', name: 'Henry Moore', email: 'henry@example.com', totalSpent: 2800, lastTransactionDate: daysAgo(8), transactionCount: 6, isActive: true },
      { id: 'c-009', name: 'Isabel Taylor', email: 'isabel@example.com', totalSpent: 5200, lastTransactionDate: daysAgo(25), transactionCount: 11, isActive: true },
      { id: 'c-010', name: 'James Anderson', email: 'james@example.com', totalSpent: 7300, lastTransactionDate: daysAgo(105), transactionCount: 18, isActive: false },
    ]

    return this.customerModel.insertMany(docs) as any
  }
}
