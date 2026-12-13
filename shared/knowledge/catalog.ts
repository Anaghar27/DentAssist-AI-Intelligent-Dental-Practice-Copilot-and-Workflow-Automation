export const educationTopics = ['oral-hygiene', 'dry-mouth', 'dental-sealants', 'fluoride'] as const

export const knowledgeTopics = {
  'oral-hygiene': { title: 'Brushing and cleaning between teeth', question: 'How often should people brush and clean between their teeth?' },
  'dry-mouth': { title: 'Dry mouth and saliva', question: 'What is dry mouth and why is saliva important?' },
  'dental-sealants': { title: 'Dental sealants', question: 'How do dental sealants protect back teeth from cavities?' },
  'fluoride': { title: 'Fluoride and enamel', question: 'How does fluoride help protect tooth enamel?' },
} as const
