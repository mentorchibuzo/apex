'use client';

import { useMemo } from 'react';
import { motion } from 'motion/react';
import GuidedStep from './GuidedStep';

const RENDERERS = { guided_step: GuidedStep };

export default function ApexBlocks({ blocks, onSend }) {
  const list = useMemo(() => (Array.isArray(blocks) ? blocks.filter(b => b && b.type === 'guided_step') : []), [blocks]);
  if (!list.length) return null;
  return (
    <div className="space-y-3">
      {list.map((b, i) => (
        <motion.div
          key={`guided-${i}`}
          initial={{ opacity: 0, y: 14 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: '-30px' }}
          transition={{ duration: 0.35, delay: Math.min(i * 0.06, 0.24) }}
        >
          <GuidedStep block={b} onSend={onSend} />
        </motion.div>
      ))}
    </div>
  );
}
