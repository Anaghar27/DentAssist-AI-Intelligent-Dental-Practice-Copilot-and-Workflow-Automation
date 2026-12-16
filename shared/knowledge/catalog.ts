// Live demo inference has a separate, fixed embedding budget.
export const liveDemoTopics = ['oral-hygiene', 'dry-mouth', 'dental-sealants', 'fluoride'] as const

export const educationTopics = [...liveDemoTopics, 'tooth-decay', 'gum-disease', 'diabetes', 'oral-cancer'] as const

export const knowledgeTopics = {
  'oral-hygiene': { title: 'Brushing and cleaning between teeth', question: 'How often should people brush and clean between their teeth?' },
  'dry-mouth': { title: 'Dry mouth and saliva', question: 'What is dry mouth and why is saliva important?' },
  'dental-sealants': { title: 'Dental sealants', question: 'How do dental sealants protect back teeth from cavities?' },
  'fluoride': { title: 'Fluoride and enamel', question: 'How does fluoride help protect tooth enamel?' },
  'tooth-decay': { title: 'Tooth decay and cavities', question: 'How do bacteria in dental plaque cause tooth decay?' },
  'gum-disease': { title: 'Signs of gum disease', question: 'What are possible signs of gum disease?' },
  'diabetes': { title: 'Diabetes and oral health', question: 'How is diabetes linked to gum disease?' },
  'oral-cancer': { title: 'Oral cancer and risk factors', question: 'What are risk factors for oral cancer?' },
} as const
