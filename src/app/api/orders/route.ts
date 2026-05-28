import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/db'
import { auth } from '@/lib/auth'
import { isAdmin } from '@/lib/auth/admin'

// GET /api/orders - Lista pedidos
export async function GET(request: NextRequest) {
  try {
    const session = await auth()
    if (!session?.user?.email) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const { searchParams } = new URL(request.url)
    const status = searchParams.get('status')
    const email = searchParams.get('email')
    const limit = Math.min(parseInt(searchParams.get('limit') || '50') || 50, 100)

    const where: Record<string, unknown> = {}
    if (status) where.status = status

    const admin = isAdmin(session.user.email)
    if (admin) {
      // Admins can filter by an arbitrary email if provided
      if (email) where.customerEmail = { contains: email, mode: 'insensitive' }
    } else {
      // Regular users only ever see their own orders
      where.customerEmail = session.user.email
    }

    const orders = await prisma.order.findMany({
      where: Object.keys(where).length > 0 ? where : undefined,
      include: {
        product: true,
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    })

    return NextResponse.json(orders)
  } catch (error) {
    console.error('Erro ao buscar pedidos:', error)
    return NextResponse.json({ error: 'Erro ao buscar pedidos' }, { status: 500 })
  }
}
