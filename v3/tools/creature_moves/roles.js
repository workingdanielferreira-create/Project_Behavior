/* The library creatures' bones by role (lib.js explains the fields). Names without the trailing _<number>.
   Bipeds: spine[] (above the hips), neck, head, arms {L:[upper, fore, hand], R}, legs {L:[thigh, shin, foot] (or the whole chain), R}, tail[].
   Quads: spine[], neck[], head, jaw, ears[], tail[], legs [{b: whole chain hip -> toe, s: +1 left / -1 right, f: 1 front}].
   o: options (big = size / 1.8 m; biped: weapon 'R'|'L', fall 'back'|'fwd'; walk: {T, stride, lift, duty, arm, lean}; idle: {...}). */
const MX=LIBGEN.mixamo;
const Q=(b,s,f)=>({b,s,f:f?1:0});
// ---------- bipeds
ROLES.ghoul=MX('mixamorig',{o:{walk:{arm:8}}});
ROLES.cultist=MX();
ROLES.hornedhost=MX('mixamorig',{rest:'aDown',restA:40});
ROLES.scarecrowmonster=MX('mixamorig',{o:{fall:'fwd'}});
ROLES.minotaur=MX('mixamorig',{o:{fall:'fwd',walk:{arm:10}}});
ROLES.ogre=MX('mixamorig',{legs:{L:['mixamorigLeftUpLeg','mixamorigLeftLeg','mixamorigLeftLeg'],R:['mixamorigRightUpLeg','mixamorigRightLeg','mixamorigRightLeg']},o:{fall:'fwd',walk:{arm:10,lift:.1}}});
ROLES.orcwarrior=MX('mixamorig',{base:'skin',rest:'aDown'});   // its only clip is a punch lunge: made from the T-pose, arms down
ROLES.oldking=MX('mixamorig',{head:'mixamorigHead',arms:{R:['mixamorigRightArm','mixamorigRightForeArm','mixamorigRightHand'],L:['RightArm2','RightForeArm2','RightHand2']},o:{weapon:'R'}});
ROLES.lizardblue=(()=>{const p='Sword_And_Shield_Idle1mixamorig';return MX(p,{tail:['Tail1','joint1','joint2'],
  attach:[['Sword_And_Shield_Idle1Lizardman_lowjoint1',p+'RightHand'],['Sword_And_Shield_Idle1Lizardman_lowjoint3',p+'LeftForeArm']],o:{weapon:'R'}});})();
ROLES.apegoblin={t:'biped',spine:['Spine','Spine2'],head:'Head',arms:{L:['UpperArmL','LowerArmL','HandL'],R:['UpperArmR','LowerArmR','HandR']},legs:{L:['UpperLegL','LowerLegL','FootL'],R:['UpperLegR','LowerLegR','FootR']},base:'walk',o:{fall:'fwd',armHitK:.4}};
ROLES.catfishmech={t:'biped',spine:['CC_Base_Waist','CC_Base_Spine01','CC_Base_Spine02'],arms:{L:['CC_Base_L_Upperarm','CC_Base_L_Forearm','CC_Base_L_Hand'],R:['CC_Base_R_Upperarm','CC_Base_R_Forearm','CC_Base_R_Hand']},
  legs:{L:['CC_Base_L_Thigh','CC_Base_L_Calf','CC_Base_L_Foot'],R:['CC_Base_R_Thigh','CC_Base_R_Calf','CC_Base_R_Foot']},o:{fall:'fwd',armHitK:.3,walk:{arm:5,lift:.1}}};
ROLES.snapjaw={t:'biped',spine:['CC_Base_Waist','CC_Base_Spine01','CC_Base_Spine02'],neck:'CC_Base_NeckTwist01',head:'CC_Base_Head',arms:{L:['CC_Base_L_Upperarm','CC_Base_L_Forearm','CC_Base_L_Hand'],R:['CC_Base_R_Upperarm','CC_Base_R_Forearm','CC_Base_R_Hand']},
  legs:{L:['CC_Base_L_Thigh','CC_Base_L_Calf','CC_Base_L_Foot'],R:['CC_Base_R_Thigh','CC_Base_R_Calf','CC_Base_R_Foot']},base:'bind',rest:'aDown'};
ROLES.cragle={t:'biped',root:'spine_ik',spine:['spine001','spine002'],neck:'spine003',head:'spine006',jaw:'jaw',arms:{L:['upper_armL','forearmL','handL'],R:['upper_armR','forearmR','handR']},
  legs:{L:['thighL','shinL','footL'],R:['thighR','shinR','footR']},tail:['tail001','tail002','tail003','tail004','tail005','tail006','tail007'],o:{fall:'fwd',walk:{lean:8,arm:6}}};
ROLES.cyborgoni={t:'biped',spine:['CyberdemonRigJNT_waist','CyberdemonRigJNT_chest'],neck:'CyberdemonRigJNT_neck',head:'CyberdemonRigJNT_head',
  arms:{L:['CyberdemonRigJNT_shoulder_l','CyberdemonRigJNT_elbow_l','CyberdemonRigJNT_wrist_l'],R:['CyberdemonRigJNT_shourder_r','CyberdemonRigJNT_erbow_r','CyberdemonRigJNT_wrist_r']},
  legs:{L:['CyberdemonRigJNT_hip_l','CyberdemonRigJNT_knee_l','CyberdemonRigJNT_ankle_l'],R:['CyberdemonRigJNT_hip_r','CyberdemonRigJNT_knee_r','CyberdemonRigJNT_ankre_r']},
  attach:[['CyberdemonRigJNT_sword_r','CyberdemonRigJNT_wrist_r'],['CyberdemonRigJNT_sword_l','CyberdemonRigJNT_wrist_l']],o:{weapon:'R',walk:{arm:10}}};
ROLES.cyclops={t:'biped',spine:['Spine','Torso'],neck:'Neck',head:'Head',jaw:'Jaw',arms:{L:['UpperarmL','ForearmL','HandL'],R:['UpperarmR','ForearmR','HandR']},legs:{L:['ThighL','ShinL','FootL'],R:['ThighR','ShinR','FootR']},o:{fall:'fwd',walk:{arm:10}}};
ROLES.infandum={t:'biped',spine:['Lord_Infandum_Spine1','Lord_Infandum_Spine2','Lord_Infandum_Spine3','Lord_Infandum_Spine4','Lord_Infandum_Ribcage'],neck:'Lord_Infandum_Neck1',head:'Lord_Infandum_Head',
  arms:{L:['Lord_Infandum_LUpperarm','Lord_Infandum_LForearm','Lord_Infandum_LPalm'],R:['Lord_Infandum_RUpperarm','Lord_Infandum_RForearm','Lord_Infandum_RPalm']},
  legs:{L:['Lord_Infandum_LThigh','Lord_Infandum_LCalf','Lord_Infandum_LCalf'],R:['Lord_Infandum_RThigh','Lord_Infandum_RCalf','Lord_Infandum_RCalf']},o:{fall:'fwd',walk:{stride:.6,lift:.05,bob:.01,arm:6}}};
ROLES.jester={t:'biped',spine:['Bip001_Spine1','Bip001_Spine2'],neck:'Bip001_Neck',head:'Bip001_Head',arms:{L:['Bip001_L_UpperArm','Bip001_L_Forearm','Bip001_L_Hand'],R:['Bip001_R_UpperArm','Bip001_R_Forearm','Bip001_R_Hand']},
  legs:{L:['Bip001_L_Thigh','Bip001_L_Calf','Bip001_L_Foot'],R:['Bip001_R_Thigh','Bip001_R_Calf','Bip001_R_Foot']}};
ROLES.lizardlord={t:'biped',spine:['Bip001_Spine','Bip001_Spine1','Bip001_Spine2'],neck:'Bip001_Neck',head:'Bip001_Neck1',arms:{L:['Bip001_L_UpperArm','Bip001_L_Forearm','Bip001_L_Hand'],R:['Bip001_R_UpperArm','Bip001_R_Forearm','Bip001_R_Hand']},
  legs:{L:['Bip001_L_Thigh','Bip001_L_Calf','Bip001_L_Foot'],R:['Bip001_R_Thigh','Bip001_R_Calf','Bip001_R_Foot']},tail:['Bip001_Tail','Bip001_Tail1','Bip001_Tail2','Bip001_Tail3'],
  attach:[['Bip001_Head','Bip001_Neck1'],['Dummy001','Bip001_Neck1'],['sword_1_dummi','Bip001_R_Hand']],o:{weapon:'R',walk:{arm:8}}};
ROLES.lizardman={t:'biped',spine:['spine','chest'],neck:'neck',head:'head',jaw:'jaw',arms:{L:['L_arm','L_elbow','L_wrist'],R:['R_arm','R_elbow','R_wrist']},legs:{L:['L_leg','L_knee','L_ankle'],R:['R_leg','R_knee','R_ankle']},o:{walk:{lean:6}}};
ROLES.oni={t:'biped',spine:['Spine','Spine1','Spine2'],neck:'Neck',head:'Head',arms:{L:['LeftArmL','LeftForeArmL','LeftHandL'],R:['RightArmR','RightForeArmR','RightHandR']},
  legs:{L:['UpLegL','LeftLegL','LeftLegL'],R:['UpLegR','RightLegR','RightLegR']},attach:[['HeelIkL','LeftLegL'],['HeelIkR','RightLegR']],o:{weapon:'R'}};
ROLES.orcaxe={t:'biped',spine:['DEF-spine001','DEF-spine002','DEF-spine003'],neck:'DEF-spine004',head:'DEF-spine006',arms:{L:['DEF-upper_armL','DEF-forearmL','DEF-handL'],R:['DEF-upper_armR','DEF-forearmR','DEF-handR']},
  legs:{L:['DEF-thighL','DEF-shinL','DEF-footL'],R:['DEF-thighR','DEF-shinR','DEF-footR']},attach:[['ORG-spine003','DEF-spine003']],o:{weapon:'R'}};
ROLES.plaguedoctor={t:'biped',spine:['b_Belly','b_Chest'],neck:'b_Neck',head:'b_Face',arms:{L:['b_Arm_Upper_Left','b_Arm_Lower_Left','b_Hand_Left'],R:['b_Arm_Upper_Right','b_Arm_Lower_Right','b_Hand_Right']},
  legs:{L:['b_Leg_Left_Upper','b_Leg_Left_Lower','b_Foot_Left'],R:['b_Leg_rIGHT_Upper','b_Leg_Right_Lower','b_Foot_Right']},o:{weapon:'L'}};
ROLES.reptilesoldier={t:'biped',spine:['Base_HumanSpine1','Base_HumanSpine2','Base_HumanSpine3','Base_HumanSpine4','Base_HumanRibcage'],neck:'Base_HumanNeck1',head:'Base_HumanHead',
  arms:{L:['Base_HumanLUpperarm','Base_HumanLForearm','Base_HumanLPalm'],R:['Base_HumanRUpperarm','Base_HumanRForearm','Base_HumanRPalm']},legs:{L:['Base_HumanLThigh','Base_HumanLCalf','Base_HumanLFoot'],R:['Base_HumanRThigh','Base_HumanRCalf','Base_HumanRFoot']},
  tail:['Base_HumanTail1','Base_HumanTail2','Base_HumanTail3','Base_HumanTail4','Base_HumanTail5'],base:'walk',o:{weapon:'R'}};
ROLES.scarecrow={t:'biped',spine:['Spine02','Spine01','Spine'],neck:'neck',head:'Head',arms:{L:['LeftArm','LeftForeArm','LeftHand'],R:['RightArm','RightForeArm','RightHand']},legs:{L:['LeftUpLeg','LeftLeg','LeftFoot'],R:['RightUpLeg','RightLeg','RightFoot']},base:'walk'};
ROLES.scourger={t:'biped',spine:['SpineParent1','Spine1','Chest'],neck:'Neck1',head:'Head',jaw:'Jaw',arms:{L:['UpperArmL','ForearmL','HandL'],R:['UpperArmR','ForearmR','HandR']},
  legs:{L:['Main_ThighL','Main_Lower_LegL','Main_FootL'],R:['Main_ThighR','Main_Lower_LegR','Main_FootR']},tail:['TailBase'],o:{fall:'fwd',weapon:'R'}};
ROLES.servantgolem={t:'biped',spine:['RIG_golem_V1B_Body_1','RIG_golem_V1B_Body_2'],head:'RIG_golem_V1B_head',arms:{L:['RIG_golem_V1B_hand_L'],R:['RIG_golem_V1B_hand_R']},
  legs:{L:['RIG_golem_V1B_leg_L','RIG_golem_V1B_knee_L','RIG_golem_V1B_foot_L'],R:['RIG_golem_V1B_leg_R','RIG_golem_V1B_knee_R','RIG_golem_V1B_foot_R']},o:{walk:{arm:0}}};
ROLES.spirit={t:'biped',spine:['Character1_Spine','Character1_Spine1','Character1_Spine2'],neck:'Character1_Neck',head:'Character1_Head',arms:{L:['Character1_LeftArm','Character1_LeftForeArm','Character1_LeftHand'],R:['Character1_RightArm','Character1_RightForeArm','Character1_RightHand']},
  legs:{L:['Character1_LeftUpLeg','Character1_LeftLeg','Character1_LeftFoot'],R:['Character1_RightUpLeg','Character1_RightLeg','Character1_RightFoot']}};
ROLES.treeman={t:'biped',spine:['spine','chest'],neck:'neck',head:'head',arms:{L:['L_arm','L_elbow','L_wrist'],R:['R_arm','R_elbow','R_wrist']},legs:{L:['L_leg','L_knee','L_foot'],R:['R_leg','R_knee','R_foot']},o:{fall:'fwd',walk:{arm:8}}};
ROLES.unfallenking={t:'biped',spine:['DEF-spine001','DEF-spine002','DEF-spine003'],neck:'DEF-spine004',head:'DEF-spine006',arms:{L:['DEF-upper_armL','DEF-forearmL','DEF-handL'],R:['DEF-upper_armR','DEF-forearmR','DEF-handR']},
  legs:{L:['DEF-thighL','DEF-shinL','DEF-footL'],R:['DEF-thighR','DEF-shinR','DEF-footR']},o:{fall:'fwd',weapon:'R'}};
ROLES.walkerbot={t:'biped',spine:['spine_01','spine_02'],neck:'neck_01',head:'head',legs:{L:['thigh_l','calf_l','foot_l'],R:['thigh_r','calf_r','foot_r']}};
ROLES.werewolf={t:'biped',spine:['Bone001','Bone002','Bone003'],head:'Bone004',jaw:'Bone005',ears:['Bone004_L','Bone004_R'],arms:{L:['Bone002_L001','Bone002_L002','Bone002_L003'],R:['Bone002_R001','Bone002_R002','Bone002_R003']},
  legs:{L:['Bone_L001','Bone_L002','Bone_L003'],R:['Bone_R001','Bone_R002','Bone_R003']},tail:['Bone_R008','Bone_R009','Bone_R010','Bone_R011','Bone_R012'],o:{fall:'fwd',walk:{lean:6}}};
// ---------- quadrupeds
ROLES.alphawolf={t:'quad',spine:['mid-back','chest'],neck:['neck1','neck2'],head:'head',ears:['earl','earr001'],tail:['tail1','tail2','tail3','tail4','tail5','tail6'],base:'walk',
  legs:[Q(['arm_upl','arm_midl','arm_lowl','handl'],1,1),Q(['arm_upr001','arm_midr001','arm_lowr001','handr001'],-1,1),Q(['leg_upl','mid_legl','leg_lowl','footl','toel'],1),Q(['leg_upr001','mid_legr001','leg_lowr001','footr001','toer'],-1)]};
ROLES.arcticfox={t:'quad',spine:['chest_panthArma'],neck:['neck_panthArma'],head:'head_panthArma',jaw:'jaw_panthArma',ears:['earR_panthArma','earL_panthArma'],tail:['tail1_panthArma','tail2_panthArma','tail3_panthArma','tail4_panthArma'],
  legs:[Q(['shoulderL_panthArma','armL_panthArma','finngersL_panthArma'],1,1),Q(['shoulderR_panthArma','armR_panthArma','fingersR_panthArma'],-1,1),Q(['hipL_panthArma','kneeL_panthArma','footL_panthArma','toesL_panthArma'],1),Q(['hipR_panthArma','kneeR_panthArma','footR_panthArma','toesR_panthArma'],-1)]};
ROLES.blackdragon={t:'quad',spine:['pelvic_1','paunch','breast'],neck:['ACT_neck_4','ACT_neck_3','ACT_neck_2','ACT_neck_1'],head:'head',jaw:'Bone',tail:['tail_1','tail_2','tail_3','ik_ACT_tail_5'],
  legs:[Q(['upper_arm_L','ik_underarm_L','Hand_L'],1,1),Q(['upper_arm_R','ik_underarm_R','Hand_R'],-1,1),Q(['Oberschenkel_L','lowerleg_L','kneecap_Act_L'],1),Q(['Oberschenkel_R','lowerleg_R','kneecap_Act_R'],-1)],o:{big:3}};
ROLES.camel={t:'quad',spine:['Back002'],neck:['Neck001','Neck002','Neck003','Neck004','Neck005','Neck006'],head:'Head',jaw:'Jaw',tail:['Tail001','Tail002','Tail003'],
  legs:[Q(['Sholder_L','FrontLeg001_L','FrontLeg002_L','FrontFoot_R'],-1,1),Q(['Sholder_R','FrontLeg001_R','FrontLeg002_R','FrontFoot_L'],1,1),Q(['Hip_R','BackLeg001_L','BackLeg002_L','BackFoot_L'],-1),Q(['Hip_L','BackLeg001_R','BackLeg002_R','BackFoot_R'],1)]};
ROLES.cow={t:'quad',spine:['spine2','spine3','Spine4','Spine5','spine6'],neck:['neck2','neck'],head:'head',ears:['earR','earL'],tail:['tail0','tail2'],
  legs:[Q(['lfl1','lfl2','twfL','feetfL'],1,1),Q(['lfr1','lfr2','twfR','feetfR'],-1,1),Q(['lbl1','lbl2','twbL','feetbL'],1),Q(['lbr1','lbr2','twbR','feetbR'],-1)]};
ROLES.deer={t:'quad',spine:['Bip001_Spine1'],neck:['Bip001_Neck','Bip001_Neck1'],head:'Bip001_Head',
  legs:[Q(['Bip001_L_UpperArm','Bip001_L_Forearm','Bip001_L_Hand'],1,1),Q(['Bip001_R_UpperArm','Bip001_R_Forearm','Bip001_R_Hand'],-1,1),Q(['Bip001_L_Thigh','Bip001_L_Calf','Bip001_L_Foot'],1),Q(['Bip001_R_Thigh','Bip001_R_Calf','Bip001_R_Foot'],-1)]};
ROLES.eurodragon={t:'quad',spine:['DEF-Spine001','DEF-Spine002','DEF-Spine003','DEF-Spine004'],neck:['DEF-Spine005','DEF-neck','DEF-neck001','DEF-neck002','DEF-neck003'],head:'DEF-neck004',jaw:'DEF-Bone',
  tail:['DEF-tail','DEF-tail001','DEF-tail002','DEF-tail003','DEF-tail004','DEF-tail005','DEF-tail006','DEF-tail007'],
  legs:[Q(['DEF-upper_armL','DEF-forearmL','DEF-forearmL001','DEF-forearmL002'],1,1),Q(['DEF-upper_armR','DEF-forearmR','DEF-forearmR001','DEF-forearmR002'],-1,1),Q(['DEF-thighL','DEF-shinL','DEF-footL','DEF-toeL'],1),Q(['DEF-thighR','DEF-shinR','DEF-footR','DEF-toeR'],-1)],o:{big:2.2}};
ROLES.fennec={t:'quad',spine:['Bip01_Spine','Bip01_Spine1','Bip01_Spine2'],neck:['Bip01_Neck','Bip01_Neck1'],head:'Bip01_Head',jaw:'BN_Mouth_01',ears:['BN_Ears_L_01','BN_Ears_R_01'],tail:['BN_Tail_01','BN_Tail_02','BN_Tail_03','BN_Tail_04'],base:'walk',
  legs:[Q(['Bip01_L_UpperArm','Bip01_L_Forearm','Bip01_L_Hand'],1,1),Q(['Bip01_R_UpperArm','Bip01_R_Forearm','Bip01_R_Hand'],-1,1),Q(['Bip01_L_Thigh','Bip01_L_Calf','Bip01_L_HorseLink','Bip01_L_Foot'],1),Q(['Bip01_R_Thigh','Bip01_R_Calf','Bip01_R_HorseLink','Bip01_R_Foot'],-1)]};
ROLES.fox={t:'quad',spine:['b_Spine01','b_Spine02'],neck:['b_Neck'],head:'b_Head',tail:['b_Tail01','b_Tail02','b_Tail03'],
  legs:[Q(['b_LeftUpperArm','b_LeftForeArm','b_LeftHand'],1,1),Q(['b_RightUpperArm','b_RightForeArm','b_RightHand'],-1,1),Q(['b_LeftLeg01','b_LeftLeg02','b_LeftFoot01','b_LeftFoot02'],1),Q(['b_RightLeg01','b_RightLeg02','b_RightFoot01','b_RightFoot02'],-1)]};
ROLES.griffin={t:'quad',spine:['main001'].map(n=>n+'_Armature'),neck:['main002_Armature'],head:'main002_Armature',tail:['main004_Armature','main005_Armature','main006_Armature','main007_Armature','main008_Armature'],
  legs:[Q(['fl01L_Armature','fl02L_Armature','fl03L_Armature'],1,1),Q(['fl01R_Armature','fl02R_Armature','fl03R_Armature'],-1,1),Q(['bl01L_Armature','bl02L_Armature','bl03L_Armature','bl04L_Armature'],1),Q(['bl01R_Armature','bl02R_Armature','bl03R_Armature','bl04R_Armature'],-1)]};
ROLES.hare={t:'quad',spine:['body003','body002','body001'],neck:['neck002','neck001'],head:'Head001',ears:['ear001L','ear001R'],tail:['tail001'],
  legs:[Q(['FrontLeg001L','FrontLeg002L','FrontLeg003L','FrontLeg004L','FrontLeg005L'],1,1),Q(['FrontLeg001R','FrontLeg002R','FrontLeg003R','FrontLeg004R','FrontLeg005R'],-1,1),Q(['BackLeg001L','BackLeg002L','BackLeg003L','BackLeg004L'],1),Q(['BackLeg001R','BackLeg002R','BackLeg003R','BackLeg004R'],-1)]};
ROLES.nightbeast={t:'quad',spine:['spine4','spine5'],neck:[],head:'head1',tail:[],
  legs:[Q(['Lleg2','Lleg3','Llegnub'],1,1),Q(['Rleg2','Rleg3','Rlegnub'],-1,1),Q(['Lbackleg2','Lbackleg3','Lbackleg4'],1),Q(['Rbackleg2','Rbackleg3','Rbackleg4'],-1)]};
ROLES.predator={t:'quad',spine:['DEF-spine001','DEF-spine002','DEF-spine003'],neck:['DEF-spine004','DEF-spine005'],head:'DEF-spine006',tail:['DEF-tail001','DEF-tail002','DEF-tail003','DEF-tail004'],
  legs:[Q(['DEF-thighL','DEF-shinL','DEF-footL','DEF-r_toeL'],1,1),Q(['DEF-thighR','DEF-shinR','DEF-footR','DEF-r_toeR'],-1,1),Q(['DEF-upper_armL','DEF-forearmL','DEF-handL','DEF-f_toeL'],1),Q(['DEF-upper_armR','DEF-forearmR','DEF-handR','DEF-f_toeR'],-1)]};
ROLES.spinebeast={t:'quad',spine:['Bone001','Bone002'],neck:['Bone003','Bone004','Bone005'],head:'Bone009',jaw:'Bone006',tail:['Bone013','Bone014','Bone015','Bone016','Bone017','Bone018','Bone019','Bone020'],
  legs:[Q(['Bone029','Bone030','Bone031','Bone032','Bone044','Bone045','Bone046','Bone047','Bone048','Bone049','Bone050'],-1,1),Q(['Bone033','Bone034','Bone035','Bone036','Bone037','Bone038','Bone039','Bone040','Bone041','Bone042','Bone043'],1,1),
    Q(['Bone051','Bone052','Bone053','Bone054','Bone055','Bone056','Bone057','Bone058','Bone059','Bone060','Bone061','Bone062','Bone063'],-1),Q(['Bone064','Bone065','Bone066','Bone067','Bone068','Bone069','Bone070','Bone071','Bone072','Bone073','Bone074','Bone075','Bone076'],1)],o:{big:2.2}};
ROLES.wolfpup={t:'quad',spine:['RigSpine1','RigSpine2','RigSpine3','RigChest'],neck:['RigNeck1','RigNeck2','RigNeck3','RigNeck4'],head:'RigHead',jaw:'RigJaw1',ears:['RigLEar1','RigREar1'],tail:['RigTail1','RigTail2','RigTail3','RigTail4','RigTail5','RigTail6'],
  legs:[Q(['RigLFLeg1','RigLFLeg2','RigLFLeg3','RigLFLegAnkle','RigLFLegDigit11'],1,1),Q(['RigRFLeg1','RigRFLeg2','RigRFLeg3','RigRFLegAnkle','RigRFLegDigit11'],-1,1),Q(['RigLBLeg1','RigLBLeg2','RigLBLeg3','RigLBLegAnkle','RigLBLegDigit11'],1),Q(['RigRBLeg1','RigRBLeg2','RigRBLeg3','RigRBLegAnkle','RigRBLegDigit11'],-1)]};
ROLES.wursr={t:'quad',spine:['Spine2'],neck:['Neck'],head:'Head',jaw:'Jaw',ears:['EarL','EarR'],tail:['Tail','TailTip'],
  legs:[Q(['ShoulderL','UpperForeLegL','LowerForeLegL','ForeLegL'],1,1),Q(['ShoulderR','UpperForeLegR','LowerForeLegR','ForeLegR'],-1,1),Q(['HipL','UpperHindLegL','LowerLegL','HindFootL'],1),Q(['HipR','UpperHindLegR','LowerLegR','HindFootR'],-1)],o:{big:1.6}};
ROLES.zagmatorah={t:'quad',spine:['Spine02','Spine01'],neck:['Neck03','Neck02','Neck01'],head:'Head',jaw:'LowerHead',tail:['Tail01','Tail02','Tail03','Tail04','Tail05','Tail06','Tail07','Tail08','Tail09','Tail10'],
  legs:[Q(['UpperArm_l','ArmConnection_l','ForeArm_l','Arm_l'],1,1),Q(['UpperArm_r','ArmConnection_r','ForeArm_r','Arm_r'],-1,1),Q(['UpperLeg_l','LegConnection_l','ForeLeg_l','ForeLegConnection_l','FeetConnection_l','Feet_l'],1),Q(['UpperLeg_r','LegConnection_r','ForeLeg_r','ForeLegConnection_r','FeetConnection_r','Feet_r'],-1)],o:{big:2.5}};
ROLES.hydra={t:'quad',spine:['LizardSpine1','LizardSpine2','LizardSpine3','LizardRibcage'],neck:['LizardNeck1'],head:'LizardHub002Bone002',tail:['LizardTail1','LizardTail2','LizardTail3','LizardTail4','LizardTail5','LizardTail6','LizardTail7','LizardTail8','LizardTail9','LizardTail10'],
  legs:[Q(['LizardLFrontLegUpper','LizardLFrontLegLower','LizardLFrontLegPalm2','LizardLFrontLegDigit01'],1,1),Q(['LizardRFrontLegUpper','LizardRFrontLegLower','LizardRFrontLegPalm2','LizardRFrontLegDigit01'],-1,1),
    Q(['LizardLLegThigh','LizardLLegCalf','LizardLLegAnkle1','LizardLLegAnkle2','LizardLLegDigit01'],1),Q(['LizardRRearLegThigh','LizardRRearLegCalf','LizardRRearLegAnkle1','LizardRRearLegAnkle2','LizardRRearLegDigit01'],-1)],o:{big:2.2,walk:{yaw:8}}};
ROLES.leviathan={t:'quad',spine:['spine005','spine006','spine007','spine008'],neck:['spine009','spine010'],head:'spine013',jaw:'spine012',tail:['Tail','Tail001','Tail002','Tail003','Tail004'],
  legs:[Q(['front_thighL','front_shinL','front_footL'],1,1),Q(['front_thighR','front_shinR','front_footR'],-1,1),Q(['thighL','shinL','footL'],1),Q(['thighR','shinR','footR'],-1)],o:{big:2.2}};
// ---------- generic chains (lib.js LIBGEN.TYPES.gen): mode swim / fly / rigid / plant / crawl / worm
const G=(mode,o)=>Object.assign({t:'gen',mode},o);
const W=(b,k,s)=>({b,k,s});const F=(from,n,k,extra)=>Object.assign({b:{from,n},k},extra||{});
// flyers
ROLES.bat=G('fly',{body:['Bone005','Bone007'],head:'Bone014',chains:[W(['Bone015','Bone016','Bone017'],'wing'),W(['Bone015(mirrored)','Bone016(mirrored)','Bone017(mirrored)'],'wing'),W(['Bone009','Bone010'],'leg'),W(['Bone009(mirrored)','Bone010(mirrored)'],'leg')]});
ROLES.beebird=G('fly',{body:['abdomen_root_jnt31'],head:'head_Jnt4',chains:[F('r_wingroot_jnt37_37',6,'wing'),F('l_wingroot_jnt43_43',6,'wing'),F('abdomen_jnt0132_30',3,'tail'),
  F('l_foreleg_jnt0149_53',4,'leg'),F('r_foreleg_jnt0199_103',4,'leg'),F('l_hindleg_jnt0169_73',4,'leg'),F('r_hindleg_jnt0179_83',4,'leg')],o:{flapA:35,walkT:.16,idleT:.16,flyPitch:10}});
ROLES.flyingbeast=G('fly',{body:['Col_1_Armature','Col_2_Armature'],head:'Cabeca_Armature',chains:[W(['Asa1_L_Armature','Asa2_L_Armature','Asa3_L_Armature'],'wing'),W(['Asa1_R_Armature','Asa2_R_Armature','Asa3_R_Armature'],'wing'),
  W(['Coxa_L_Armature','Perna_L_Armature','Pe_L_Armature'],'leg'),W(['Coxa_R_Armature','Perna_R_Armature','Pe_R_Armature'],'leg'),W(['Braco_L_Armature','AnteBraco_L_Armature','Garra_L_Armature'],'arm'),W(['Braco_R_Armature','AnteBraco_R_Armature','Garra_R_Armature'],'arm')]});
ROLES.megawyvern=G('fly',{body:['Bip001_Spine1','Bip001_Spine2'],head:'Bip001_Head',jaw:'Bone001',chains:[W(['Bip001_L_UpperArm','Bip001_L_Forearm'],'wing'),W(['Bip001_R_UpperArm','Bip001_R_Forearm'],'wing'),
  W(['Bip001_L_Thigh','Bip001_L_Calf'],'leg'),W(['Bip001_R_Thigh','Bip001_R_Calf'],'leg'),F('Bone019_060_69',8,'tail')],o:{flapA:30,walkT:1.1}});
ROLES.moth=G('fly',{body:[],head:'head',chains:[W(['wing_L'],'wing'),W(['wing_R'],'wing'),W(['tail_01','tail_02'],'tail')],o:{flapA:45,walkT:.5}});
ROLES.redwyvern=G('fly',{body:['torso','torso2'],head:'head',jaw:'lower_mouth',chains:[W(['wings','group','group2'],'wing'),W(['wings2','group3','group4','group5'],'wing'),W(['tail','tail2','tail3','tail4'],'tail'),
  W(['legs','group6','group8'],'leg'),W(['legs2','group7','group9'],'leg')]});
ROLES.seagull=G('fly',{body:['Bn-Back-2'],head:'Bn-Head',chains:[W(['Bn-L-Wing-1','Bn-L-Wing-2','Bn-L-Wing-3','Bn-L-Wing-4'],'wing'),W(['Bn-R-Wing-1','Bn-R-Wing-2','Bn-R-Wing-3','Bn-R-Wing-4'],'wing'),W(['Bn-Tail'],'tail')]});
ROLES.swiftdragon=G('fly',{body:['spine_016','spine_027','spine_038','spine_049'],head:'head25',jaw:'jaw_0126',chains:[W(['l_shoulder73','l_forearm74','l_hand75'],'wing'),W(['r_shoulder114','r_forearm115','r_hand116'],'wing'),
  W(['l_hip160','l_knee161'],'leg'),W(['r_hip172','r_knee173'],'leg'),F('tail_01183_183',12,'tail')],o:{flapA:35,walkT:.9}});
ROLES.butterfly=G('fly',{chains:[],o:{bfly:['Wings_Side1_Wings_Side1','Wings_Top1_Wings_Top1']}});
ROLES.butterflyblue=G('fly',{chains:[],o:{bfly:['pasted__Wings_Side1_Wings_Side1','pasted__Wings_Top1_Wings_Top1']}});
// floaters
ROLES.drone=G('fly',{body:['body'],chains:[W(['armR0','armR1','armR2','armR3'],'tent'),W(['armL0','armL1','armL2','armL3'],'tent')],o:{flapA:0,flyPitch:12,hitK:1.2,landRoll:88}});
ROLES.bogking=G('fly',{body:['Spine1','Spine2','Spine3'],head:'Head',jaw:'Jaw',chains:[W(['Shoulder_Left','Elbow_Left','Hand_Left'],'arm'),W(['Shoulder_Right','Elbow_Right','Hand_Right'],'arm'),W(['joint9','joint10','joint11','joint12','joint13','joint14'],'tail'),
  W(['Beard_1','Beard_2','Beard_3','Beard_4','Beard_5'],'tent')],o:{flapA:0,flyPitch:10}});
ROLES.jellyfish=G('swim',{axis:'pitch',body:['Bone002','Bone003','Bone024','Bone025','Bone026'],chains:[F('Bone004_4',5,'tent'),F('Bone009_9',5,'tent'),F('Bone014_14',5,'tent'),F('Bone019_19',5,'tent')],o:{swimA:6,walkT:1.4}});
// swimmers
ROLES.azureleviathan=G('swim',{axis:'yaw',body:['body','tail','tail2','tail3','tail4','tail5','tail6'],head:'head',jaw:'injaw',o:{swimA:14}});
ROLES.bloop=G('swim',{axis:'pitch',body:['Bone003','Bone004','Bone005','Bone006'],chains:[W(['Bone007','Bone008','Bone009'],'tail'),W(['Bone009L','Bone007L','Bone008L'],'fin'),W(['Bone009R','Bone007R','Bone008R'],'fin')],o:{swimA:6}});
ROLES.moonleviathan=G('swim',{axis:'yaw',body:['neck','chest','spine','hips','tail1','tail2','tail3','tail4','tail5','tail6'],head:'head',jaw:'jaw_top',
  chains:[F('b_T_tent_jnt_1_L_013',5,'tent'),F('b_T_tent_jnt_1_R_029',5,'tent'),F('shld_tent_L_034',6,'tent'),F('shld_tent_R_041',6,'tent')],o:{swimA:10}});
ROLES.mythicwhale=G('swim',{axis:'pitch',body:['Neck'],head:'Head',jaw:'Chin',chains:[W(['Fin_1L','Fin_2L','Fin_3L','Fin_4L','Fin_5L'],'fin'),W(['Fin_1R','Fin_2R','Fin_3R','Fin_4R','Fin_5R'],'fin'),W(['Tail_1','Tail_2','Tail_3','Tail_4','Tail_5','Tail_7','Tail_8','Tail_9'],'tail')],o:{swimA:4,walkT:2.4}});
ROLES.orca=G('swim',{axis:'pitch',body:['SpineJoint_01','SpineJoint_02','SpineJoint_03','SpineJoint_04','SpineJoint_05','SpineJoint_06','Tail_Joint_01'],head:'HeadJoint',jaw:'JawJoint',
  chains:[W(['Left_PectoralJoint_01','Left_PectoralJoint_02','Left_PectoralJoint_03'],'fin'),W(['Right_PectoralJoint_01','Right_PectoralJoint_02','Right_PectoralJoint_03'],'fin'),W(['DorsalFinJoint_01','DorsalFinJoint_02','DorsalFinJoint_03'],'tent')]});
ROLES.seamonster=G('swim',{axis:'yaw',body:['Bone','Bone004','Bone002','Bone006','Bone001','Bone005','Bone003','Bone007'],head:'Bone016',jaw:'Bone017',
  chains:[W(['Bone012l','Bone013l','Bone014l','Bone015l'],'fin'),W(['Bone012r','Bone013r','Bone014r','Bone015r'],'fin')]});
ROLES.spermwhale=G('swim',{axis:'pitch',body:['Bone007','Bone008','Bone009','Bone010'],head:'Bone004',jaw:'Bone005',chains:[W(['Bone011l001','Bone012l001','Bone013l'],'fin'),W(['Bone011r001','Bone012r001','Bone013r'],'fin')],o:{swimA:7}});
ROLES.turtle=G('swim',{axis:'pitch',body:[],head:'Head001_Hawksbillarmature',jaw:'Jaw_Hawksbillarmature',chains:[W(['Flipper_L001_Hawksbillarmature','Flipper_L002_Hawksbillarmature','Flipper_L003_Hawksbillarmature'],'fin'),
  W(['Flipper_R001_Hawksbillarmature','Flipper_R002_Hawksbillarmature','Flipper_R003_Hawksbillarmature'],'fin'),W(['Hind_L001_Hawksbillarmature','Hind_L002_Hawksbillarmature'],'fin'),W(['Hind_R001_Hawksbillarmature','Hind_R002_Hawksbillarmature'],'fin')],o:{pivot:[0,.5,.3],walkT:1.6}});
ROLES.zorag=G('swim',{axis:'yaw',body:['Spine_1','Spine_2','Tail'],head:'Head',jaw:'JawBottom_1',chains:[F('Esca_1_037',9,'tent')]});
ROLES.kraken=G('plant',{o:{walks:1,sway:9},body:[],chains:['Bone001_02','Bone013_014','Bone025_026','Bone037_038','Bone049_050','Bone061_061','Bone073_072','Bone085_084'].map((b,i)=>F(b,11,'tent',{ph:i*.13}))});
ROLES.seal=G('swim',{axis:'pitch',body:['chest','neck'],head:'head',jaw:'mouth',chains:[W(['uparm_L','arm_L','hand_L'],'fin'),W(['uparm_R','arm_R','hand_R'],'fin'),W(['tail00','tail01'],'tail')],o:{lunge:.18}});
// serpents / worms
ROLES.chinesedragon=G('swim',{axis:'yaw',body:{from:'drgon_04',n:13},head:'drgon_025',jaw:'drgon_064',chains:[F('drgon_0206',11,'tail')],o:{swimA:10}});
ROLES.seaserpent=G('swim',{axis:'yaw',body:['khop_1','khop_2','khop_3','khop_4','khop_5','khop_6'],head:'head',o:{swimA:8}});
ROLES.sandworm=G('worm',{body:['Bone01','Bone02','Bone03','Bone04'],o:{wiggle:3}});
// plants
ROLES.tentacle=G('plant',{chains:[W(['Bone001','Bone002','Bone003'],'tent')],o:{sway:6}});
ROLES.tentacleplant=G('plant',{chains:['joint16_01','joint15_00','joint9_012','Joint3_018','Joint2_026','Joint1_034'].map((b,i)=>F(b,7,'tent',{ph:i*.17}))});
// whole bodies, objects
ROLES.antqueen=G('rigid',{o:{fall:'back'}});
ROLES.fireelemental=G('rigid',{o:{hop:.04,fall:'fwd'}});
ROLES.iceelemental=G('rigid',{o:{hop:.04,fall:'fwd'}});
ROLES.squidlich=G('rigid',{chains:[W(['AXE_retop_uvw_unfold3d'],'arm')],o:{fall:'fwd',hop:.02}});
ROLES.wrecker=G('rigid',{jaw:'Dientes',o:{hop:.02}});
ROLES.bladesword=G('fly',{chains:[],o:{flapA:0,flyPitch:-8,landRoll:88}});
ROLES.chestmimic=G('rigid',{jaw:'Chest_Top1',o:{hop:.12,fall:'fwd',edge:.3}});
ROLES.chestmonster=G('rigid',{jaw:'Top',chains:[W(['Bone001','Bone002','Bone003','Bone004'],'tent')]});
ROLES.hatchling=G('crawl',{chains:[W(['Rear','Tail','Tail_Midsection','Tail_End','Tail_Tip'],'tail')],o:{wiggle:8}});
ROLES.odingolem=G('rigid',{body:['Bone_Spine1','Bone_Spine2'],head:'Bone_Head',chains:[W(['Bone_LArm1','Bone_LArm21','Bone_LArm22'],'arm'),W(['Bone_RArm1','Bone_RArm21','Bone_RArm22'],'arm')],o:{hop:.02,fall:'fwd'}});
ROLES.dummy=G('rigid',{skip:['attack','walk'],o:{fall:'back',edge:.25},body:['Spine1','Spine2','Spine3','Spine4'],head:'Neck',chains:[W(['Spine2','Spine3','Spine4'],'tent')]});
// ---------- many legs, crabs, birds, odd ones
ROLES.arachnobeast={t:'bug',head:'RigHead',jaws:['RigJaw'],abdomen:['RigTail1','RigTail2','RigTail3'],base:'walk',
  legs:[1,2,3,4].map(i=>({b:['RigL'+i+'Leg1','RigL'+i+'Leg2','RigL'+i+'Leg3'],s:1})).concat([1,2,3,4].map(i=>({b:['RigR'+i+'Leg1','RigR'+i+'Leg2','RigR'+i+'Leg3'],s:-1})))};
ROLES.elementalcrab={t:'quad',spine:['body_end_jnt'],neck:['neck_end_jnt3'],head:'body_top_jnt',
  legs:[Q(['L_foreleg_jnt1','L_foreleg_jnt2','L_foreleg_jnt3','L_foreleg_jnt4'],1,1),Q(['R_foreleg_jnt1','R_foreleg_jnt2','R_foreleg_jnt3','R_foreleg_jnt4'],-1,1),
    Q(['L_hindleg_jnt6','L_hindleg_jnt7','L_hindleg_jnt8','L_hindleg_jnt9'],1),Q(['R_hindleg_jnt6','R_hindleg_jnt7','R_hindleg_jnt8','R_hindleg_jnt9'],-1)]};
ROLES.crab=G('crawl',{body:['joint14'],chains:[W(['joint1','joint2'],'arm'),W(['joint4','joint5'],'arm'),W(['joint10'],'tent'),W(['joint12'],'tent')],o:{wiggle:3,hop:.02}});
ROLES.shadowhand=G('crawl',{body:['Base_HumanSpine','Base_HumanRibcage'],head:'Base_HumanHead',
  chains:[2,3,4,5].map((d,i)=>W(['Base_HumanLDigit'+d+'1','Base_HumanLDigit'+d+'2','Base_HumanLDigit'+d+'3'],'tent')),o:{wiggle:2,sway:5}});
ROLES.penguin={t:'biped',spine:['Penguin001'],neck:'Penguin005',head:'AnimalHead',arms:{L:['Pectoral_L','Pectoral_L001','Pectoral_L002'],R:['Pectoral_R','Pectoral_R001','Pectoral_R002']},
  legs:{L:['Leg_L','Leg_L001','Leg_L002'],R:['Leg_R','Leg_R001','Leg_R002']},peck:1};
ROLES.robin={t:'biped',spine:[],head:'head',arms:{L:['upperarm_L','arm_L','arm_L'],R:['upperarm_R','arm_R','arm_R']},legs:{L:['thigh_L','leg_L','foot_L'],R:['thigh_R','leg_R','foot_R']},peck:1,tail:['tail']};
ROLES.mimic={t:'biped',spine:['DEF-SPINE'],head:'DEF-HEAD',jaw:'DEF-BOTTOM-02',arms:{L:['DEF-ARM01L','DEF-FOREARM01L','DEF-HANDL'],R:['DEF-ARM01R','DEF-FOREARM01R','DEF-HANDR']},
  legs:{L:['DEF-LEG01L','DEF-SHIN01L','DEF-FOOTL'],R:['DEF-LEG01R','DEF-SHIN01R','DEF-FOOTR']},base:'run'};
// complete sets of its own: only dead is made (from its own death, kept on the floor)
for(const id of ['bandtroll','leathdrake','orc','pachy','skeleton_mage','skeleton_rogue','stego','wyvern'])ROLES[id]={t:'own'};
// the mimic's rig is flat (every bone a child of ROOT): its chains are rebuilt as virtual parents (attach ... 'chain'), parents first
{const A=[],c=(ch)=>{for(let i=1;i<ch.length;i++)A.push(['DEF-'+ch[i],'DEF-'+ch[i-1],1]);};
  c(['HIPS','SPINE','HEAD']);for(const s of ['L','R']){c(['SPINE','SHOULDER'+s,'ARM01'+s,'ARM02'+s,'FOREARM01'+s,'FOREARM02'+s,'HAND'+s]);
    for(const f of ['A','B','C'])c(['HAND'+s,'PALM-'+f+s,'FINGER-'+f+'01'+s,'FINGER-'+f+'02'+s,'FINGER-'+f+'03'+s]);c(['HAND'+s,'THUMB-01'+s,'THUMB-02'+s,'THUMB-03'+s]);
    c(['HIPS','LEG01'+s,'LEG02'+s,'SHIN01'+s,'SHIN02'+s,'FOOT'+s,'TOE'+s]);}
  for(const t of ['HEAD-01','EYE','TEETH-TP-M','TEETH-TP-04-M','TEETH-TP-01-M','TEETH-TP-02-M','TEETH-TP-03-M'].concat([1,2,3,4,5,6,7,8].flatMap(i=>['L','R'].map(s=>'TEETH-TP-0'+i+s))))A.push(['DEF-'+t,'DEF-HEAD',1]);
  A.push(['DEF-BOTTOM-02','DEF-HIPS',1]);c(['BOTTOM-02'].concat(Array.from({length:18},(_,i)=>'TONGUE-'+String(i+1).padStart(2,'0'))));
  for(const t of ['TEETH-BT-M'].concat([1,2,3,4,5,6,7].flatMap(i=>['L','R'].map(s=>'TEETH-BT-0'+i+s))))A.push(['DEF-'+t,'DEF-BOTTOM-02',1]);
  ROLES.mimic.attach=A;ROLES.mimic.spine=['DEF-SPINE'];}
// review round 1: bigger attacks / flinches where they did not read
{const T=(id,o)=>{ROLES[id].o=Object.assign(ROLES[id].o||{},o);};
  for(const id of ['alphawolf','hare','wolfpup','fox','camel'])T(id,{atkK:1.6});
  T('griffin',{atkK:1.6,hitK:1.5});T('iceelemental',{atkK:2,hitK:1.8});T('fireelemental',{atkK:2.2,hitK:1.5});T('antqueen',{atkK:1.8,hitK:1.8});
  T('mythicwhale',{atkK:1.8});T('seamonster',{atkK:1.6});T('scarecrow',{atkK:1.5});T('arachnobeast',{hitK:1.8});T('moth',{atkK:1.6,hitK:1.6});
  T('beebird',{atkK:1.6});T('butterflyblue',{atkK:1.6});T('butterfly',{atkK:1.4});T('jellyfish',{atkK:1.5,hitK:1.5});T('chestmimic',{atkK:1.5});}
{const T=(id,o)=>{ROLES[id].o=Object.assign(ROLES[id].o||{},o);};T('predator',{roll:62});T('robin',{fallSide:1,hitRoot:15});
  ROLES.unfallenking.attach=[['Axe_bone','DEF-handR']];}   // the axe stands at the root: carried by the right hand
ROLES.nightbeast.clips=(r,o)=>({walk:LIBGEN.walkQuadFK(r,Object.assign({},o,{thigh:6,knee:10}))});   // its legs break under foot IK (stretched skin): hip-swing walk
{const T=(id,o)=>{ROLES[id].o=Object.assign(ROLES[id].o||{},o);};for(const id of ['butterfly','butterflyblue','moth'])T(id,{landRoll:4});}
{const T=(id,o)=>{ROLES[id].o=Object.assign(ROLES[id].o||{},o);};T('megawyvern',{landRoll:80});T('redwyvern',{landRoll:80});}
ROLES.redwyvern.o.dieWingK=.3;
Object.assign(ROLES.redwyvern.o,{dieWingK:0,wingK:.001,landRoll:10});   // its wing planes swing wildly under any roll: wings held spread, it lands on its belly
// review round 3: walks that barely moved
{const T=(id,o)=>{ROLES[id].o=Object.assign(ROLES[id].o||{},o);},Wk=(id,w)=>{const o=ROLES[id].o=ROLES[id].o||{};o.walk=Object.assign(o.walk||{},w);};
  ROLES.crab.chains=ROLES.crab.chains.concat([['Leg2joint8',0],['Leg1joint8',.5],['joint8',0],['Legjoint8',.5],['LegR_1Leg3joint8',.5],['LegR_Leg3joint8',0],['LegR_2Leg3joint8',.5],['Leg3joint8',0]].map(([b,p])=>({b:[b],k:'leg',ph:p})));
  T('crab',{legA:16,legYaw:14,wiggle:5,hop:.03});
  T('sandworm',{wiggle:9});T('odingolem',{hop:.06,rock:6,lean:9});T('squidlich',{hop:.05,rock:5,lean:7});T('fireelemental',{hop:.07,lean:10,rock:5});T('iceelemental',{hop:.07,lean:10,rock:5});
  T('jellyfish',{swimA:14});T('bloop',{swimA:14,tailA:32});T('azureleviathan',{swimA:24});T('seamonster',{tailA:34,swimA:16});
  Wk('griffin',{stride:1.6,lift:.24,nod:6});Wk('spinebeast',{stride:1.6,lift:.3,yaw:10});Wk('elementalcrab',{stride:1.5,lift:.3});Wk('hydra',{stride:1.5,lift:.22,yaw:8,tail:16});
  Wk('servantgolem',{strideK:1.35,lift:.22,arm:14});Wk('spirit',{lift:.24,strideK:1.15});}
{const T=(id,o)=>{ROLES[id].o=Object.assign(ROLES[id].o||{},o);};for(const id of ['fox','hare','wolfpup','camel'])T(id,{lunge:3.2});}
{const T=(id,o)=>{ROLES[id].o=Object.assign(ROLES[id].o||{},o);};for(const id of ['seagull','flyingbeast','swiftdragon'])T(id,{flapA:30});T('bat',{wingK:.15});T('beebird',{wingK:.12});T('redwyvern',{flapA:22});}
{const T=(id,o)=>{ROLES[id].o=Object.assign(ROLES[id].o||{},o);};for(const id of ['cyclops','catfishmech','scarecrowmonster','unfallenking','cragle'])T(id,{deadArmL:-50,deadArmR:-66,fallDeg:96});}
{const Wk=(id,w)=>{const o=ROLES[id].o=ROLES[id].o||{};o.walk=Object.assign(o.walk||{},w);};for(const id of ['spinebeast','elementalcrab','griffin','hydra','servantgolem','spirit'])Wk(id,{byHip:1});
  Wk('spinebeast',{stride:1.2,lift:.22});Wk('elementalcrab',{stride:1.1,lift:.2});Wk('griffin',{stride:1.3,lift:.18});Wk('hydra',{stride:1.2,lift:.18});Wk('servantgolem',{strideK:1,stride:1.1,lift:.16});Wk('spirit',{stride:1.1,lift:.16});}
// review round 4
{const T=(id,o)=>{ROLES[id].o=Object.assign(ROLES[id].o||{},o);};T('spermwhale',{dieFlat:1,swimA:11});T('orca',{dieFlat:1});T('seamonster',{dieFlat:1});T('bladesword',{landPitch:88,landRoll:0});
  T('tentacleplant',{curlK:-.6});T('moonleviathan',{whipK:.3});T('scourger',{fallDeg:100,deadArmL:-50,deadArmR:-66});T('catfishmech',{fallDeg:100});T('werewolf',{fall:'fwd',deadArmL:-50,deadArmR:-66});}
Object.assign(ROLES.spermwhale.o,{settle:false});Object.assign(ROLES.tentacleplant.o||(ROLES.tentacleplant.o={}),{settle:false,curlK:.35});
// round 6: propped / upright deaths roll onto a flank instead (fallSide), hurts with no spine lean the whole body back (hitRoot)
{const T=(id,o)=>{ROLES[id].o=Object.assign(ROLES[id].o||{},o);};
  for(const id of ['scourger','catfishmech','cragle','scarecrowmonster','unfallenking'])T(id,{fallSide:1,hitRoot:8,hitK:1.4});}
{const T=(id,o)=>{ROLES[id].o=Object.assign(ROLES[id].o||{},o);};
  for(const id of ['oldking','cyborgoni','plaguedoctor','lizardman','werewolf','mimic','infandum','ghoul','orcwarrior'])T(id,{fallSide:1,hitRoot:6});
  for(const id of ['zorag','moonleviathan','chinesedragon'])T(id,{dieFlat:1,settle:false});}
// round 7: props / wings / robes / plates that stand up off a dead body: everything below the torso is a ragdoll part (falls until it touches)
{const T=(id,o)=>{ROLES[id].o=Object.assign(ROLES[id].o||{},o);};const RAG={floppy:'.*',floppyMax:85,passes:3};
  for(const id of ['oldking','cyborgoni','plaguedoctor','scourger','infandum','mimic','scarecrowmonster','lizardman','cragle','catfishmech'])T(id,{settle:RAG});
  T('zorag',{settle:undefined,settleO:RAG});T('chinesedragon',{settle:undefined,settleO:RAG});}
{const T=(id,o)=>{ROLES[id].o=Object.assign(ROLES[id].o||{},o);};const RAG={floppy:'.*',floppyMax:85,passes:3};
  for(const id of ['leviathan','predator','blackdragon','fox','zagmatorah'])T(id,{settle:RAG});
  for(const id of ['seal','orca','chestmimic','tentacle','redwyvern','bogking','crab','moth','seagull','swiftdragon','hatchling','seamonster','kraken','tentacleplant','moonleviathan'])
    T(id,{settle:ROLES[id].o&&ROLES[id].o.settle===false?false:undefined,settleO:RAG});}
// round 8: hurts that barely read
{const T=(id,o)=>{ROLES[id].o=Object.assign(ROLES[id].o||{},o);};T('robin',{hitRoot:26,hitK:1.6});T('unfallenking',{hitRoot:0,hitK:1.7});
  T('walkerbot',{hitK:1.6});T('scourger',{hitK:1.8,hitRoot:12});}
{const T=(id,o)=>{ROLES[id].o=Object.assign(ROLES[id].o||{},o);};T('chestmonster',{hitK:1.7});T('seaserpent',{hitK:1.8});T('bat',{hitK:1.8});
  T('chestmimic',{settle:undefined,settleO:undefined});T('predator',{settle:undefined});}   // the ragdoll broke the box apart / flipped the predator
// round 9: attacks that stayed in place
{const T=(id,o)=>{ROLES[id].o=Object.assign(ROLES[id].o||{},o);};T('fox',{lunge:5.5});T('wolfpup',{lunge:5.5});T('hare',{lunge:5,atkK:-1.3});
  T('butterfly',{lunge:.6});T('butterflyblue',{lunge:.6});}
{const T=(id,o)=>{ROLES[id].o=Object.assign(ROLES[id].o||{},o);};
  T('fireelemental',{lean:15,hop:.1,rock:7});T('squidlich',{hop:.08,rock:8,lean:10});
  T('spirit',{walk:Object.assign(ROLES.spirit.o.walk,{lift:.24,stride:1.3})});T('griffin',{walk:Object.assign(ROLES.griffin.o.walk,{stride:1.5,lift:.26})});
  T('hydra',{walk:Object.assign(ROLES.hydra.o.walk,{yaw:14,tail:26,stride:1.4})});}
// round 10: winged / wide quads stood on a wing tip when rolled onto a flank: they collapse belly-down instead
{const T=(id,o)=>{ROLES[id].o=Object.assign(ROLES[id].o||{},o);};T('blackdragon',{roll:14});T('zagmatorah',{roll:14});T('leviathan',{roll:30});}
{const T=(id,o)=>{ROLES[id].o=Object.assign(ROLES[id].o||{},o);};for(const id of ['blackdragon','zagmatorah','leviathan'])T(id,{tiK:.6,settleAt:.45,settleDur:.5});}
// flat / wide swimmers stood on edge passing through a belly-up roll: sink flat (or onto a flank) instead
{const T=(id,o)=>{ROLES[id].o=Object.assign(ROLES[id].o||{},o);};T('moonleviathan',{roll:12});T('chinesedragon',{roll:12});T('zorag',{roll:92});T('bloop',{roll:92});}
{const T=(id,o)=>{ROLES[id].o=Object.assign(ROLES[id].o||{},o);};T('chinesedragon',{settle:false});}
// round 11: the wrecker's teeth are a separate node: they ride the body (no jaw); the walkerbot's gun hangs off the head bone, so the head stays still
ROLES.wrecker.jaw=undefined;ROLES.wrecker.attach=[['Dientes','Modelo_LP']];ROLES.walkerbot.neck=undefined;ROLES.walkerbot.head=undefined;
{ROLES.walkerbot.o=Object.assign(ROLES.walkerbot.o||{},{hitK:.6});}
// swimmers whose hurt / attack tipped the whole body like a plank: bend through the body chain, keep the body level, lunge forward
{const T=(id,o)=>{ROLES[id].o=Object.assign(ROLES[id].o||{},o);};
  for(const id of ['spermwhale','azureleviathan','seaserpent','orca','bloop'])T(id,{hitPitch:.2,hitBend:4,atkPitch:.2,lunge:.35});
  T('spermwhale',{swimA:14,tailA:34});T('bloop',{swimA:12,tailA:34});}
// the shadow hand walks on its fingers: each finger is a leg (alternating), the hand sways over them
ROLES.shadowhand.chains=[2,3,4,5].map((d,i)=>({b:['Base_HumanLDigit'+d+'1','Base_HumanLDigit'+d+'2','Base_HumanLDigit'+d+'3'],k:'leg',ph:[0,.5,.25,.75][i]}));
{ROLES.shadowhand.o=Object.assign(ROLES.shadowhand.o||{},{legA:28,legYaw:6,wiggle:4,hop:.03});}
ROLES.orcwarrior.restA=38;{const T=(id,o)=>{ROLES[id].o=Object.assign(ROLES[id].o||{},o);};T('orcwarrior',{walk:Object.assign((ROLES.orcwarrior.o||{}).walk||{},{arm:22})});T('wrecker',{hop:.05,rock:4,lean:6});}
{ROLES.wrecker.o=Object.assign(ROLES.wrecker.o||{},{hop:.13,rock:8,lean:8,walkT:.95});}
// round 13: quads whose foot IK sub-chain is too short to stride: hip-swing walk (FK) with big swings
for(const [id,a,k] of [['griffin',26,36],['hydra',22,30],['spinebeast',24,34],['elementalcrab',22,30]])ROLES[id].clips=(r,o)=>({walk:LIBGEN.walkQuadFK(r,Object.assign({},o,{thigh:a,knee:k}))});
{ROLES.shadowhand.o.whipLegs=1;ROLES.shadowhand.o.whipK=.6;}
{const T=(id,o)=>{ROLES[id].o=Object.assign(ROLES[id].o||{},o);};T('spermwhale',{swimA:28});T('bloop',{swimA:24,lunge:.6});T('seaserpent',{hitK:2.6});T('azureleviathan',{hitBend:7,lunge:.6});T('spermwhale',{lunge:.6});}
{const T=(id,o)=>{ROLES[id].o=Object.assign(ROLES[id].o||{},o);};T('spinebeast',{settle:{floppyMax:20}});}
ROLES.elementalcrab.clips=(r,o)=>({walk:LIBGEN.walkQuadFK(r,Object.assign({},o,{thigh:13,knee:16}))});
// round 15
{const T=(id,o)=>{ROLES[id].o=Object.assign(ROLES[id].o||{},o);};T('scarecrowmonster',{sideLimbK:.1});T('catfishmech',{sideLimbK:.1});T('cragle',{sideLimbK:.15,walk:Object.assign((ROLES.cragle.o||{}).walk||{},{stride:1.5,lift:.22})});
  T('hare',{atkK:-.8});}
{const T=(id,o)=>{ROLES[id].o=Object.assign(ROLES[id].o||{},o);};T('mimic',{sideLimbK:1});T('scourger',{sideLimbK:1});}   // keeping the limbs close broke these two
// round 16
ROLES.hydra.clips=(r,o)=>({walk:LIBGEN.walkQuadFK(r,Object.assign({},o,{thigh:22,knee:30,yaw:12,tail:30}))});
ROLES.elementalcrab.clips=(r,o)=>({walk:LIBGEN.walkQuadFK(r,Object.assign({},o,{thigh:16,knee:18,trot:1}))});
{const T=(id,o)=>{ROLES[id].o=Object.assign(ROLES[id].o||{},o);};T('cyborgoni',{sideLimbK:.1});T('cragle',{sideLimbK:.05,sideSettle:.6});T('ghoul',{sideLimbK:.1,walk:Object.assign((ROLES.ghoul.o||{}).walk||{},{stride:.9,lift:.12})});T('hare',{atkK:-.5,lunge:6});}
{const T=(id,o)=>{ROLES[id].o=Object.assign(ROLES[id].o||{},o);};T('seagull',{wingK:.15});T('swiftdragon',{dieT:1.1});}
{ROLES.jellyfish.o=Object.assign(ROLES.jellyfish.o||{},{pulse:['Bone002']});}
{for(const id of ['bat','moth','seagull','swiftdragon'])ROLES[id].o=Object.assign(ROLES[id].o||{},{dieLevel:-1});}
{ROLES.swiftdragon.o.dieLevel=-.5;}
{const T=(id,o)=>{ROLES[id].o=Object.assign(ROLES[id].o||{},o);};T('bat',{dieLevelEnd:0});T('seagull',{dieFlare:-30});T('swiftdragon',{dieLevel:-1,dieDrop:2.2,diePitchK:.3});}
{ROLES.swiftdragon.o.dieTouch=.3;}
{Object.assign(ROLES.swiftdragon.o,{dieWingK:.3,dieLevel:0,dieTouch:.5});}
{ROLES.moth.o.whipTail=1.6;}
{const T=(id,o)=>{ROLES[id].o=Object.assign(ROLES[id].o||{},o);};T('seagull',{flapA:20,atkPitch:2.4,lunge:.45});T('swiftdragon',{flapA:42,atkPitch:2.4,lunge:.45,dieWingK:.15});T('moth',{whipTail:-2.4});}
{ROLES.swiftdragon.o.atkPitch=1.6;}
{ROLES.chestmonster.o=Object.assign(ROLES.chestmonster.o||{},{lagK:.25});}
{ROLES.seal.o.finMid=45;}
{ROLES.swiftdragon.o.flapA=34;}
{ROLES.swiftdragon.o.flapA=27;}
{ROLES.chestmonster.o.lagK=.25;}
{ROLES.swiftdragon.o.flapC=-12;}
{Object.assign(ROLES.tentacle.o,{curlBase:1.5,curlEarly:70});}
{ROLES.tentacle.o.plantFall=-40;}
{Object.assign(ROLES.tentacle.o,{curlEarly:-10,fallEarly:.45,curlBase:.5});}
{Object.assign(ROLES.tentacle.o,{curlK:-.5,curlEarly:20});}
{Object.assign(ROLES.tentacle.o,{dieT:1.25,fallEarly:.7,curlEarly:40});}
{Object.assign(ROLES.tentacle.o,{lagK:.3});}
{Object.assign(ROLES.tentacle.o,{midCurl:.35});}
{Object.assign(ROLES.tentacle.o,{plantFall:-75,fallEarly:.45});}
{ROLES.tentacle.o.endCurl=.2;}
{Object.assign(ROLES.sandworm.o,{walkT:1.7,wiggle:4,wormA:18,walkX:ph=>({Bone01:[9+3*Math.sin(2*Math.PI*ph),0,5*Math.sin(2*Math.PI*(ph+.25))]})});}
{ROLES.sandworm.body=['Bone01_00','Bone02_01','Bone03_02','Bone04_03'];ROLES.sandworm.o.walkX=ph=>({Bone01_00:[6+3*Math.sin(2*Math.PI*ph),0,5*Math.sin(2*Math.PI*(ph+.25))]});ROLES.sandworm.o.wormA=10;}
{const S=Math.sin,T=2*Math.PI;ROLES.sandworm.o.wormA=22;ROLES.sandworm.o.walkX=ph=>{const m=8*Math.max(0,S(T*2*ph));return {Bone01_00:[11+4*S(T*ph),0,6*S(T*(ph+.25))],Bone05_06:[m,0,0],Bone07_04:[-m,0,0],Bone06_07:[0,m,0],Bone08_05:[0,-m,0]};};}
{const C=Math.cos,T=2*Math.PI;Object.assign(ROLES.odingolem.o,{walkT:1.8,hop:.05,lean:10,rock:3,walkX:ph=>{const a=-34*C(2*T*ph),e=-12*Math.max(0,-C(2*T*ph));return {Bone_LArm1_05:[a,0,0],Bone_RArm1_024:[a,0,0],Bone_LArm21_06:[e,0,0],Bone_RArm21_025:[e,0,0]};}});}
{const G2=ROLES.servantgolem;G2.arms={L:['RIG_golem_V1B_shoulder_L','RIG_golem_V1B_hand_L'],R:['RIG_golem_V1B_shoulder_R','RIG_golem_V1B_hand_R']};G2.o.walk=Object.assign(G2.o.walk||{},{arm:12,stride:1.25,lift:.2});}
{const C=Math.cos,T=2*Math.PI;Object.assign(ROLES.odingolem.o,{lean:15,walkX:ph=>{const a=6-24*C(2*T*ph);return {Bone_LArm1_05:[a,0,0],Bone_RArm1_024:[a,0,0]};}});}
{const C=Math.cos,S=Math.sin,T=2*Math.PI;ROLES.odingolem.o.walkX=ph=>{const a=8-26*C(2*T*ph),up=Math.max(0,-S(2*T*ph)),e=-30*up;return {Bone_LArm1_05:[a-8*up,0,0],Bone_RArm1_024:[a-8*up,0,0],Bone_LArm21_06:[e,0,0],Bone_RArm21_025:[e,0,0]};};}
{Object.assign(ROLES.hatchling.o,{rollDeg:100,wiggle:6});}
{ROLES.hatchling.o.rollDeg=22;}
{ROLES.hatchling.o.wiggle=10;}
{Object.assign(ROLES.hatchling.o,{rollDeg:172,flipAt:.5});}
{ROLES.odingolem.o.hop=.09;}
