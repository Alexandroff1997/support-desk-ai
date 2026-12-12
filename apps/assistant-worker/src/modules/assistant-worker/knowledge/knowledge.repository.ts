import { Injectable } from '@nestjs/common';
import { PgService } from '../../../platform/db/pg.service';
import type { AssistantModel, PolicySource } from '../model/assistant-model';

@Injectable()
export class KnowledgeRepository {
  constructor(private readonly pg: PgService) {}

  async find(
    model: AssistantModel,
    question: string,
    signal?: AbortSignal,
    customerVisibleOnly = false,
  ): Promise<PolicySource[]> {
    signal?.throwIfAborted();
    const embedding = await model.embed(question, signal, 'query');
    signal?.throwIfAborted();
    const db = await this.pg.getDataSource();
    signal?.throwIfAborted();
    return db.query<PolicySource[]>(
      `SELECT source_id AS "sourceId", title, content AS text
       FROM ai.chunks
       WHERE embedding_model = $2
         AND (embedding OPERATOR(extensions.<=>) $1::extensions.vector) <= $3
         AND (NOT $4::boolean OR customer_visible)
       ORDER BY embedding OPERATOR(extensions.<=>) $1::extensions.vector, source_id
       LIMIT 3`,
      [
        JSON.stringify(embedding),
        model.embeddingModel,
        model.maxCosineDistance ?? 0.35,
        customerVisibleOnly,
      ],
    );
  }
}
