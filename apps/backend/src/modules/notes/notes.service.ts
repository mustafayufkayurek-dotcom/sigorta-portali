import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '@/prisma/prisma.service';
import { toTitleCaseTR } from '@/common/utils/text-helpers';
import {
  assertClaimFileAccess,
  normalizeRequestUser,
} from '@/common/helpers/claim-file-scope.helper';
import { scopesFromUser } from '@/common/helpers/document-download-access';

@Injectable()
export class NotesService {
  constructor(private prisma: PrismaService) {}

  private async assertNoteClaimAccess(claimFileId: string | null | undefined, user: any) {
    if (!claimFileId) return;
    const requestingUser = normalizeRequestUser(user);
    if (!requestingUser) throw new ForbiddenException('Bu nota erişiminiz yok');
    const claimFile = await this.prisma.claimFile.findUnique({
      where: { id: claimFileId },
      select: {
        id: true,
        insuranceCompanyId: true,
        customerId: true,
        assignedFieldUserId: true,
        closedAt: true,
      },
    });
    if (!claimFile) throw new NotFoundException('Not bulunamadı');
    const { insuranceCompanyIds, assistantCustomerIds } = scopesFromUser(user);
    assertClaimFileAccess(claimFile, requestingUser, insuranceCompanyIds, assistantCustomerIds);
  }

  async findAll(
    params?: {
      page?: number;
      limit?: number;
      claimFileId?: string;
      noteType?: string;
    },
    user?: any,
  ) {
    const page = Number(params?.page) || 1;
    const limit = Number(params?.limit) || 20;
    const skip = (page - 1) * limit;

    const where: any = {};
    if (params?.claimFileId) where.claimFileId = params.claimFileId;
    if (params?.noteType) where.noteType = params.noteType;

    if (params?.claimFileId) {
      await this.assertNoteClaimAccess(params.claimFileId, user);
    }

    const [data, total] = await Promise.all([
      this.prisma.note.findMany({
        where,
        skip,
        take: limit,
        include: {
          author: { select: { id: true, firstName: true, lastName: true } },
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.note.count({ where }),
    ]);

    return {
      data,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOne(id: string, user?: any) {
    const note = await this.prisma.note.findUnique({
      where: { id },
      include: {
        author: { select: { id: true, firstName: true, lastName: true } },
        claimFile: { select: { id: true, fileNo: true } },
      },
    });
    if (!note) {
      throw new NotFoundException('Not bulunamadı');
    }
    await this.assertNoteClaimAccess(note.claimFileId, user);
    return note;
  }

  async create(data: any, userId: string, user?: any) {
    const payload = { ...data };
    if (typeof payload.content === 'string') {
      payload.content = toTitleCaseTR(payload.content.trim()) || payload.content.trim();
    }
    await this.assertNoteClaimAccess(payload.claimFileId, user ?? { id: userId });
    return this.prisma.note.create({
      data: { ...payload, authorUserId: userId },
      include: {
        author: { select: { id: true, firstName: true, lastName: true } },
      },
    });
  }

  async update(id: string, data: any, userId: string, user?: any) {
    const note = await this.findOne(id, user);
    if (note.authorUserId !== userId) {
      throw new ForbiddenException('Bu notu düzenleme yetkiniz yok');
    }
    const content =
      typeof data.content === 'string'
        ? toTitleCaseTR(data.content.trim()) || data.content.trim()
        : data.content;
    return this.prisma.note.update({
      where: { id },
      data: { content, noteType: data.noteType, isPrivate: data.isPrivate },
    });
  }

  async remove(id: string, userId: string, user?: any) {
    const note = await this.findOne(id, user);
    if (note.authorUserId !== userId) {
      throw new ForbiddenException('Bu notu silme yetkiniz yok');
    }
    await this.prisma.note.delete({ where: { id } });
    return { message: 'Not silindi' };
  }
}
