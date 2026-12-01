import { motion } from 'motion/react';

interface AnimatedTextProps {
  text: string;
  className?: string;
  as?: 'div' | 'span' | 'p';
  animationType?: 'letters' | 'words';
  duration?: number;
  delay?: number;
  staggerDelay?: number;
  initialY?: number;
  initialOpacity?: number;
  animateY?: number;
  animateOpacity?: number;
}

export default function AnimatedText({
  text,
  className = 'text-4xl font-bold',
  as = 'div',
  animationType = 'letters',
  duration = 0.6,
  delay = 0,
  staggerDelay = 0.05,
  initialY = 10,
  initialOpacity = 0,
  animateY = 0,
  animateOpacity = 1,
}: AnimatedTextProps) {
  const containerVariants = {
    hidden: { opacity: 0 },
    visible: {
      opacity: 1,
      transition: {
        staggerChildren: staggerDelay,
        delayChildren: delay,
      },
    },
  };

  const itemVariants = {
    hidden: {
      y: initialY,
      opacity: initialOpacity,
    },
    visible: {
      y: animateY,
      opacity: animateOpacity,
      transition: {
        duration,
        ease: 'easeOut' as const,
      },
    },
  };

  // Letters animate individually but stay grouped per word, so a headline
  // still wraps between words instead of breaking mid-word.
  const renderLetters = () => {
    let index = 0;
    return text.split(/(\s+)/).map((chunk, chunkIndex) => {
      if (/^\s+$/.test(chunk)) {
        return (
          <span key={`space-${chunkIndex}`} style={{ whiteSpace: 'pre' }}>
            {chunk}
          </span>
        );
      }
      return (
        <span key={`word-${chunkIndex}`} className="inline-block whitespace-nowrap">
          {chunk.split('').map((char) => {
            const key = `letter-${index++}`;
            return (
              <motion.span key={key} variants={itemVariants} className="inline-block">
                {char}
              </motion.span>
            );
          })}
        </span>
      );
    });
  };

  const renderWords = () => {
    return text.split(' ').map((word, index) => (
      <motion.span key={`word-${index}`} variants={itemVariants} className="mr-2 inline-block">
        {word}
      </motion.span>
    ));
  };

  const MotionTag = motion[as] as typeof motion.div;

  return (
    <MotionTag
      className={className}
      variants={containerVariants}
      initial="hidden"
      animate="visible"
      aria-label={text}
    >
      {animationType === 'letters' ? renderLetters() : renderWords()}
    </MotionTag>
  );
}