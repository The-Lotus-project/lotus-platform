/**
 * The About LOTUS text, word for word as supplied by the LOTUS team (10 Dec 2026).
 * Keep it verbatim: edit the wording here, not in AboutView.
 * A list item written "Term: description" shows the term in bold.
 */

export type AboutBlock = { p: string } | { list: string[] };

export type AboutSection = {
  id: string;
  title: string;
  blocks: AboutBlock[];
};

export const ABOUT_NAME = 'LOTUS';
export const ABOUT_TAGLINE = 'A Spiritual Social Media Platform';
export const ABOUT_PILLARS_LINE = 'CONNECT • LEARN • PRACTICE • GROW';
export const ABOUT_MOTTO = 'Bringing people together. Inspiring positive growth. Building a better community.';

export const ABOUT_PHILOSOPHY_FLOW = 'CONNECT → LEARN → PRACTICE → GROW';

export const ABOUT_PHILOSOPHY: { word: string; subtitle: string; text: string[] }[] = [
  {
    word: 'CONNECT',
    subtitle: 'Building Meaningful Connections',
    text: [
      'Human relationships are the foundation of a healthy society. LOTUS encourages meaningful connections based on mutual respect, sincerity, compassion, understanding, and cooperation.',
    ],
  },
  {
    word: 'LEARN',
    subtitle: 'Sharing Knowledge and Wisdom',
    text: [
      'Learning is not limited to formal education. People can learn through experiences, discussions, courses, reading, questions, and knowledge-sharing within communities.',
      'LOTUS aims to encourage lifelong learning and create an environment where knowledge can be shared freely and constructively.',
    ],
  },
  {
    word: 'PRACTICE',
    subtitle: 'Applying Knowledge in Everyday Life',
    text: [
      'Knowledge becomes more valuable when it is applied in real life. LOTUS encourages positive habits, responsible digital behavior, creativity, self-improvement, and meaningful real-world initiatives.',
    ],
  },
  {
    word: 'GROW',
    subtitle: 'Personal and Collective Development',
    text: [
      'Personal growth becomes more meaningful when it also contributes to the well-being of families, communities, and society.',
    ],
  },
];

export const ABOUT_PHILOSOPHY_CLOSING =
  'The ultimate vision of LOTUS is to encourage the collective development of individuals, relationships, knowledge, and social responsibility.';

/** Sections 1–2 come before the philosophy (section 3); sections 4–11 after it. */
export const ABOUT_BEFORE: AboutSection[] = [
  {
    id: 'what-is-lotus',
    title: 'What is LOTUS?',
    blocks: [
      { p: 'LOTUS is a modern digital social community platform designed to bring people together for meaningful connections, knowledge sharing, personal development, and collective growth.' },
      { p: 'Unlike conventional social media platforms that primarily focus on content consumption and social interactions, LOTUS aims to create a positive digital environment where people can connect, learn, share experiences, develop meaningful relationships, and contribute to the well-being of society.' },
      { p: 'At LOTUS, technology is not the ultimate goal; it is a tool for creating opportunities for human connection, learning, collaboration, and positive change.' },
      { p: 'LOTUS is more than just a social media website or application. It represents a broader vision of a community-driven digital ecosystem.' },
    ],
  },
  {
    id: 'meaning',
    title: 'The Meaning Behind LOTUS',
    blocks: [
      { p: 'The lotus flower grows and blossoms even in muddy water, symbolizing beauty, purity of purpose, resilience, and the ability to rise above challenges.' },
      { p: 'Inspired by this symbolism, LOTUS represents the journey toward awareness, knowledge, humanity, personal development, and positive transformation.' },
      { p: 'The spiritual foundation of LOTUS emphasizes inner values, self-reflection, morality, compassion, empathy, and responsible behavior.' },
      { p: 'LOTUS is not intended to promote or impose any particular religion, belief, or ideology. Instead, it aims to create an inclusive and respectful environment where people from different cultures, backgrounds, beliefs, and experiences can come together.' },
    ],
  },
];

export const ABOUT_AFTER: AboutSection[] = [
  {
    id: 'values',
    title: 'Core Values of LOTUS',
    blocks: [
      {
        list: [
          'Human Dignity and Mutual Respect: Treating every individual with respect and understanding.',
          'Inclusivity: Welcoming people from different cultures, languages, beliefs, and backgrounds.',
          'Learning and Self-Development: Promoting knowledge, skills, creativity, and positive practices.',
          'Responsible Freedom: Encouraging freedom of expression while respecting the rights and safety of others.',
          "Privacy and Security: Giving importance to protecting users' personal information, accounts, and content.",
          'Transparency and Accountability: Striving for clarity in platform rules, advertisements, community management, and administrative decisions.',
          'Real-World Connection: Encouraging users to transform online relationships and learning into positive real-world contributions.',
        ],
      },
    ],
  },
  {
    id: 'gain',
    title: 'What Can You Gain from LOTUS?',
    blocks: [
      { p: 'By becoming part of LOTUS, users can explore opportunities to:' },
      {
        list: [
          'Connect with like-minded individuals and build meaningful relationships.',
          'Express their thoughts, experiences, creativity, and activities through posts.',
          'Exchange knowledge and experiences through discussions, comments, reactions, and sharing.',
          'Showcase their interests, learning progress, and community participation through their profiles.',
          'Explore educational opportunities, courses, and skill development initiatives where available.',
          'Discover events, community activities, and announcements.',
          'Participate in a positive, supportive, and responsible digital environment.',
        ],
      },
      { p: 'The availability of these opportunities depends on the features, services, policies, and regional availability of the platform.' },
    ],
  },
  {
    id: 'features',
    title: 'Features and Community Experience',
    blocks: [
      { p: 'LOTUS aims to bring different aspects of social interaction, learning, and community participation together in one platform.' },
      { p: 'Its planned features include:' },
      {
        list: [
          'Newsfeed and Posts: Share and explore thoughts, photographs, experiences, and other permitted content.',
          'Stories and Reels: Share short-form, creative, and moment-based content.',
          'Reactions, Comments, and Sharing: Interact with content and participate in meaningful discussions.',
          'User Profiles: Manage personal identity, interests, activities, and profile information.',
          'Soulmate: A dedicated section for social connections within the profile experience.',
          'Communities: Create and participate in interest-based groups and discussions.',
          'Messaging and Notifications: Communicate with other users and receive relevant updates.',
          'Courses and Learning: Explore educational content, courses, and learning opportunities.',
          'Events: Discover and participate in online and offline events.',
          'Marketplace: Explore relevant products and services, subject to applicable rules and safety requirements.',
          'Badges and Activity: Highlight participation, achievements, and community activities.',
          'Feedback: Share suggestions, report problems, and contribute ideas for improvement.',
          'Advertisements and Announcements: Access relevant advertisements and official platform announcements.',
        ],
      },
    ],
  },
  {
    id: 'different',
    title: 'How is LOTUS Different from Other Social Media Platforms?',
    blocks: [
      { p: 'Platforms such as Facebook, Instagram, YouTube, TikTok, X, and LinkedIn each have their own purposes, strengths, and communities.' },
      { p: 'LOTUS does not claim to be superior to every existing platform in every aspect. Instead, its distinctive vision is to bring social connections, spiritual values, learning, positive practices, and holistic development together within a unified community philosophy.' },
      { p: 'Its intended approach includes:' },
      {
        list: [
          'Social Connection: Going beyond ordinary interactions to encourage meaningful relationships.',
          'Community-Centered Experience: Making values-based communities an important part of the platform.',
          'Education and Learning: Giving learning and knowledge-sharing an important place in the overall experience.',
          'Personal Development: Encouraging growth through the CONNECT → LEARN → PRACTICE → GROW philosophy.',
          'Spiritual Awareness: Providing space for self-reflection, ethical values, compassion, and mutual understanding.',
          'Social Participation: Connecting online communities with events and positive real-world initiatives.',
          'Responsible Management: Emphasizing respect, privacy, security, transparency, and accountability.',
        ],
      },
      { p: 'The actual distinction of LOTUS will ultimately depend on how successfully these principles are implemented through its features, user experience, community culture, and consistent policies.' },
    ],
  },
  {
    id: 'identity',
    title: 'The Unique Identity of LOTUS',
    blocks: [
      { p: 'LOTUS aims to establish a distinctive identity through the following principles:' },
      {
        list: [
          'A Spiritual Social Media Platform: Connecting social interaction with values, self-awareness, and inner development.',
          'A Unified Journey: Bringing CONNECT, LEARN, PRACTICE, and GROW together as the foundation of the platform.',
          'Community + Learning + Events: Integrating social networking, educational activities, and community events into one digital ecosystem.',
          'User Participation: Encouraging users to contribute through posts, discussions, communities, reactions, and feedback.',
          'Local to Global Vision: Beginning its journey in India with the aspiration of welcoming people from different countries and cultures.',
          'Social and Business Sustainability: Exploring sustainable revenue opportunities through optional premium membership, courses, advertising, and events, subject to transparent policies and applicable conditions.',
        ],
      },
    ],
  },
  {
    id: 'safety',
    title: 'A Safe, Respectful, and Responsible Digital Environment',
    blocks: [
      { p: 'A meaningful community cannot be built through good intentions alone. It also requires effective rules, technical security, responsible administration, and cooperation among its members.' },
      { p: 'LOTUS considers the following essential foundations for a healthy digital environment:' },
      {
        list: [
          'Terms of Service',
          'Privacy Policy',
          'Community Guidelines',
          'Content Review and Moderation',
          'Reporting and Feedback Systems',
          'Account Security',
          'Responsible Community Management',
        ],
      },
      { p: "Users are also encouraged to respect others' privacy, avoid harassment and hateful behavior, verify information before sharing it, respect copyright, and maintain a healthy balance in their digital lives." },
      { p: 'LOTUS is not a substitute for professional medical, mental health, legal, or financial advice.' },
    ],
  },
  {
    id: 'who',
    title: 'Who Can Be Part of LOTUS?',
    blocks: [
      { p: 'LOTUS welcomes individuals and communities who are interested in:' },
      {
        list: [
          'Building meaningful social connections and finding positive communities.',
          'Learning new things, sharing knowledge, and developing skills.',
          'Exploring self-reflection, morality, compassion, and spiritual development through respectful discussions.',
          'Participating in educational, creative, entrepreneurial, and interest-based communities.',
          'Connecting their online experiences with positive real-world activities and cooperation.',
        ],
      },
    ],
  },
  {
    id: 'future',
    title: 'The Future Vision of LOTUS',
    blocks: [
      { p: 'The long-term vision of LOTUS is to build a reliable, inclusive, and internationally accessible digital community ecosystem.' },
      { p: 'Through its website and mobile applications, LOTUS aspires to bring together accessible social networking, advanced community management, educational courses, events, membership opportunities, and other relevant services within one organized digital experience.' },
      { p: 'The future impact of LOTUS will depend on the trust of its users, platform security, content quality, community culture, service reliability, and the positive contributions it helps create in real life.' },
      { p: 'For LOTUS, growing responsibly and meaningfully is more important than simply growing bigger.' },
    ],
  },
];

export const ABOUT_COMMITMENT_TITLE = 'Our Commitment';
export const ABOUT_COMMITMENT = [
  'We envision a digital space where people do more than simply connect with one another. They learn together, practice positive values, support each other, and grow both as individuals and as a society.',
  'Our purpose is to use technology in the service of humanity, knowledge, values, and collective well-being.',
];

export const ABOUT_NOTE =
  "LOTUS represents an evolving vision and development initiative. Not every feature or service described above is necessarily fully operational or available to all users. Actual availability, eligibility, pricing, policies, and regional access will depend on the platform's implemented services and published terms. No guaranteed personal or social outcomes are promised.";
