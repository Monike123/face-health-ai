/** Measured results copied from artifacts/loso_summary.json and artifacts/physnet_train.jsonl. */

export const LOSO_MAE = [0.57, 1.17, 1.17, 1.01, 0.95, 1.16, 0.87, 3.62];
export const LOSO_MEAN_MAE = 1.31;
export const LOSO_ACC_3 = 95.6;

export const TRAIN_LOSS = [
  2.156, 0.932, 0.634, 0.501, 0.413, 0.4, 0.382, 0.347, 0.337, 0.338, 0.356, 0.302, 0.314,
  0.301, 0.293, 0.274, 0.271, 0.26, 0.28, 0.255, 0.243, 0.249, 0.245, 0.249, 0.24,
];

export const DATASETS = [
  { name: "UBFC-rPPG Dataset 1", use: "Training and validation", note: "8 webcam recordings with a reference pulse sensor" },
  { name: "SCAMPS", use: "Pipeline development", note: "Synthetic face videos with simulated pulse signals" },
  { name: "UBFC-rPPG Dataset 2", use: "Next", note: "42 subjects for a broader benchmark" },
  { name: "PURE", use: "Next", note: "Recordings with head movement" },
];

export const SOURCES = [
  { name: "POS", cite: "Wang et al., 2017", note: "Separates the pulse from lighting changes in skin colour." },
  { name: "CHROM", cite: "de Haan and Jeanne, 2013", note: "Combines colour channels to reduce motion noise." },
  { name: "PhysNet", cite: "Yu et al., 2019", note: "The 3D convolutional network design behind our PhysNetV2." },
  { name: "UBFC-rPPG", cite: "Bobbia et al., 2017", note: "The public dataset used to train and validate our model." },
  { name: "SCAMPS", cite: "McDuff et al., 2022", note: "Synthetic videos used while building the training pipeline." },
];
