import { Injectable } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import { PgService } from '../../platform/db/pg.service';
import {
  FixtureAssistantModel,
  type AssistantModel,
  type PolicySource,
} from './assistant-model';

const policies = [
  {
    sourceId: 'shipping-times',
    title: 'Сроки доставки',
    topic: 'shipping',
    text: 'Стандартная доставка занимает от 2 до 5 рабочих дней после отправки. Точный срок можно проверить по трек-номеру.',
  },
  {
    sourceId: 'shipping-tracking',
    title: 'Отслеживание доставки',
    topic: 'shipping',
    text: 'Трек-номер появляется после передачи посылки перевозчику.',
  },
  {
    sourceId: 'returns-window',
    title: 'Возврат товара',
    topic: 'returns',
    text: 'Неиспользованный товар можно вернуть в течение 14 дней с момента получения. Для оформления нужен номер заказа.',
  },
  {
    sourceId: 'returns-refund',
    title: 'Возврат средств',
    topic: 'returns',
    text: 'После приёмки возврата деньги поступают на исходный способ оплаты в течение 10 рабочих дней.',
  },
  {
    sourceId: 'payment-card',
    title: 'Оплата картой',
    topic: 'payment',
    text: 'Если оплата отклонена, проверьте лимит карты и подтверждение в приложении банка. Полные данные карты передавать поддержке не нужно.',
  },
  {
    sourceId: 'warranty-claim',
    title: 'Гарантийное обращение',
    topic: 'warranty',
    text: 'Для проверки гарантии оператору понадобятся номер заказа и описание неисправности.',
  },
  {
    sourceId: 'orders-status',
    title: 'Статус заказа',
    topic: 'order',
    text: 'Статус заказа доступен в личном кабинете. Если заказ не отображается, оператор может уточнить детали обращения.',
  },
] as const;

export async function indexFixturePolicies(
  db: DataSource,
  model: AssistantModel,
): Promise<number> {
  const chunks: Array<PolicySource & { vector: string }> = [];
  for (const policy of policies) {
    const embedding =
      model instanceof FixtureAssistantModel
        ? model.policyEmbedding(policy.topic)
        : await model.embed(`${policy.title}\n${policy.text}`);
    chunks.push({ ...policy, vector: JSON.stringify(embedding) });
  }

  await db.transaction(async (manager) => {
    for (const chunk of chunks) {
      await manager.query(
        `INSERT INTO ai.chunks (embedding_model, source_id, title, content, embedding)
         VALUES ($1, $2, $3, $4, $5::extensions.vector)
         ON CONFLICT (embedding_model, source_id) DO UPDATE
         SET title = EXCLUDED.title, content = EXCLUDED.content, embedding = EXCLUDED.embedding`,
        [
          model.embeddingModel,
          chunk.sourceId,
          chunk.title,
          chunk.text,
          chunk.vector,
        ],
      );
    }
  });
  return chunks.length;
}

@Injectable()
export class KnowledgeRepository {
  constructor(private readonly pg: PgService) {}

  async find(
    model: AssistantModel,
    question: string,
    signal?: AbortSignal,
  ): Promise<PolicySource[]> {
    signal?.throwIfAborted();
    const embedding = await model.embed(question, signal);
    signal?.throwIfAborted();
    const db = await this.pg.getDataSource();
    signal?.throwIfAborted();
    return db.query<PolicySource[]>(
      `SELECT source_id AS "sourceId", title, content AS text
       FROM ai.chunks
       WHERE embedding_model = $2
         AND (embedding OPERATOR(extensions.<=>) $1::extensions.vector) <= 0.35
       ORDER BY embedding OPERATOR(extensions.<=>) $1::extensions.vector, source_id
       LIMIT 3`,
      [JSON.stringify(embedding), model.embeddingModel],
    );
  }
}
