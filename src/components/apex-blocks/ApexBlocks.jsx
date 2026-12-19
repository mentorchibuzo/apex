'use client';

// Generated-component registry for Alex replies. Only block types with a
// matching server-side sanitizer (src/app/api/chat/route.js) render here.
import { useMemo } from 'react';
import { motion } from 'motion/react';
import GuidedStep from './GuidedStep';
import Roadmap from './Roadmap';
import KeyDates from './KeyDates';
import Predictions from './Predictions';
import LessonOutline from './LessonOutline';
import Flashcards from './Flashcards';
import PracticeSet from './PracticeSet';
import ExplainCard from './ExplainCard';
import CoursesGrid from './CoursesGrid';
import TodosCard from './TodosCard';

const RENDERERS = { guided_step: GuidedStep, roadmap: Roadmap, key_dates: KeyDates, predictions: Predictions, lesson_outline: LessonOutline, flashcards: Flashcards, practice_set: PracticeSet, explain_card: ExplainCard, courses_grid: CoursesGrid, todos_card: TodosCard };

export default function ApexBlocks({ blocks, onSend }) {
  const list = useMemo(
    () => (Array.isArray(blocks) ? blocks.filter(b => b && RENDERERS[b.type]) : []),
    [blocks]
  );
  if (!list.length) return null;
  return (
    <div className="space-y-3">
      {list.map((b, i) => {
        const Comp = RENDERERS[b.type];
        return (
          <motion.div
            key={`${b.type}-${i}`}
            initial={{ opacity: 0, y: 14 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={{ once: true, margin: '-30px' }}
            transition={{ duration: 0.35, delay: Math.min(i * 0.06, 0.24) }}
          >
            <Comp block={b} onSend={onSend} />
          </motion.div>
        );
      })}
    </div>
  );
}
