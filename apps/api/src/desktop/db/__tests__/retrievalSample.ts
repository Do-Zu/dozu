/**
 * The en/vi retrieval sample of #84, written for this test. Twelve short subjects per language, three to a page, so a
 * page is about three times what the model reads at once (128 tokens) and only its first subject is within reach. One
 * question per subject, so a third of them ask about the start of a page, a third the middle and a third the end.
 */

export type Position = 'start' | 'middle' | 'end';

export interface Question {
    query: string;
    /** 1-based page (PDF) or section (transcript) that answers it. */
    page: number;
    position: Position;
}

export interface Sample {
    language: 'en' | 'vi';
    /** One sentence per entry. */
    pages: string[][];
    questions: Question[];
}

/** The subjects on each page, in order: never two of one theme together. */
const LAYOUT = [
    [0, 4, 8],
    [3, 7, 11],
    [6, 10, 2],
    [9, 1, 5],
];
const POSITIONS: Position[] = ['start', 'middle', 'end'];

/** `subjects[i]` answers `queries[i]`. */
const sample = (language: Sample['language'], subjects: string[][], queries: string[]): Sample => ({
    language,
    pages: LAYOUT.map(page => page.flatMap(subject => subjects[subject])),
    questions: LAYOUT.flatMap((page, p) =>
        page.map((subject, at) => ({ query: queries[subject], page: p + 1, position: POSITIONS[at] }))
    ),
});

const english = sample(
    'en',
    [
        // cell energy
        [
            'Mitochondria are small organelles that release the energy a cell needs to stay alive.',
            'Each one is wrapped in two membranes, and the inner membrane is folded many times.',
            'Those folds give the organelle a large surface on which chemical reactions can take place.',
            'Muscle cells contain thousands of them because contraction uses a great deal of energy.',
        ],
        // cell proteins
        [
            'Ribosomes, by contrast, are the tiny machines that read messenger RNA and join amino acids into proteins.',
            'A newly built protein is often folded and checked before it is sent to its destination.',
            'The Golgi apparatus then sorts and packages these molecules into small vesicles.',
        ],
        // cell storage
        [
            'Lysosomes hold digestive enzymes that break down worn out parts and invading bacteria.',
            'Their contents are kept acidic so that the enzymes work only inside the lysosome.',
            'Plant cells also have a rigid wall made of cellulose that keeps them from bursting.',
            'Finally, the nucleus stores the DNA and controls which genes are switched on in each cell.',
        ],
        // revolution causes
        [
            'The French Revolution began in 1789, after years of bad harvests and heavy royal debt.',
            'King Louis the Sixteenth had called the Estates General to approve new taxes.',
            'Delegates of the common people soon declared themselves a National Assembly.',
            'They swore an oath on a tennis court not to separate until France had a constitution.',
        ],
        // revolution events
        [
            'In July a crowd stormed the Bastille, a fortress that had become a symbol of tyranny.',
            'The Assembly went on to abolish feudal privileges and to publish a declaration of rights.',
            'Church property was seized and sold to cover part of the national debt.',
        ],
        // revolution end
        [
            'War with Austria and Prussia made the political climate far more violent.',
            'During the Terror, the Committee of Public Safety sent thousands of suspects to the guillotine.',
            'Robespierre himself was arrested and executed in the summer of 1794.',
            'Five years later a young general named Napoleon Bonaparte seized power in a coup.',
        ],
        // packets
        [
            'A computer network lets machines exchange data by following agreed rules called protocols.',
            'Information is cut into packets, and every packet carries the address of its destination.',
            'Routers read that address and forward each packet one step closer to where it is going.',
            'Two packets from the same file may travel along quite different paths.',
        ],
        // protocols
        [
            'The transmission control protocol numbers the packets and asks for any lost one to be sent again.',
            'Video calls often prefer a simpler protocol, since a late packet is of no use to anyone.',
            'Before connecting, a browser asks the domain name system to translate a web name into a number.',
        ],
        // security
        [
            'The answer is kept for a while so that the same question is not asked over and over.',
            'A firewall inspects incoming traffic and blocks connections that break its rules.',
            'Encryption scrambles the contents so that someone listening on a public wifi cannot read them.',
            'Certificates signed by a trusted authority prove that a website is who it claims to be.',
        ],
        // evaporation
        [
            'Water moves continuously between the ocean, the sky and the land in what we call the water cycle.',
            'Sunlight warms the surface of the sea and turns some of the liquid into invisible vapour.',
            'As that moist air rises it cools, and the vapour condenses into the droplets that form clouds.',
            'Plants add to the moisture by releasing water through tiny pores in their leaves.',
        ],
        // groundwater
        [
            'When the droplets grow too heavy they fall as rain, or as snow where the air is freezing.',
            'Some of this water runs over the ground into streams and rivers that flow back to the sea.',
            'Another part soaks into the soil and slowly fills underground layers of rock and gravel.',
            'These aquifers supply wells and springs, sometimes thousands of years after the rain fell.',
        ],
        // ice and floods
        [
            'Glaciers hold a large share of the fresh water on the planet locked up as ice.',
            'When people pump groundwater faster than it is replaced, the land above can sink.',
            'Paving over wetlands makes floods worse because the rain has nowhere to soak in.',
        ],
    ],
    [
        'Which part of the cell releases energy?',
        'What reads messenger RNA to make proteins?',
        'Where is the genetic material of a cell kept?',
        'Why did the revolution in France break out?',
        'What happened to the property owned by the Church?',
        'Which general took over the government with a coup?',
        'How is data split up and addressed when it is sent?',
        'How does a browser find the number behind a website name?',
        'How do I know a website is really who it says it is?',
        'How do clouds form from the sea?',
        'Where does the water in wells come from?',
        'Why do floods get worse when wetlands are paved?',
    ]
);

const vietnamese = sample(
    'vi',
    [
        // cell energy
        [
            'Ty thể là bào quan nhỏ giải phóng năng lượng mà tế bào cần để duy trì sự sống.',
            'Mỗi ty thể được bao bọc bởi hai lớp màng, trong đó màng trong gấp lại nhiều lần.',
            'Các nếp gấp này tạo ra diện tích bề mặt lớn để các phản ứng hóa học diễn ra.',
            'Tế bào cơ chứa hàng nghìn ty thể vì việc co cơ tiêu tốn rất nhiều năng lượng.',
        ],
        // cell proteins
        [
            'Trong khi đó, ribôxôm là bộ máy tí hon đọc ARN thông tin và nối các axit amin thành prôtêin.',
            'Prôtêin mới được tạo ra thường phải gấp cuộn và được kiểm tra trước khi chuyển đi.',
            'Sau đó bộ máy Gôngi phân loại và đóng gói các phân tử này vào những túi nhỏ.',
        ],
        // cell storage
        [
            'Lizôxôm chứa enzim tiêu hóa để phân hủy các bộ phận già cỗi và vi khuẩn xâm nhập.',
            'Bên trong chúng có tính axit nên các enzim chỉ hoạt động trong lizôxôm.',
            'Tế bào thực vật còn có thành xenlulôzơ cứng giúp chúng không bị vỡ.',
            'Cuối cùng, nhân tế bào lưu giữ ADN và điều khiển gen nào được bật trong mỗi tế bào.',
        ],
        // revolution causes
        [
            'Cách mạng Pháp bùng nổ năm 1789, sau nhiều năm mất mùa và nợ công chồng chất.',
            'Vua Lui thứ mười sáu đã triệu tập Hội nghị ba đẳng cấp để thông qua các thứ thuế mới.',
            'Đại biểu của đẳng cấp thứ ba sớm tuyên bố mình là Quốc hội.',
            'Họ thề tại sân quần vợt sẽ không giải tán cho đến khi nước Pháp có hiến pháp.',
        ],
        // revolution events
        [
            'Tháng bảy, quần chúng tấn công ngục Bastille, biểu tượng của chế độ chuyên chế.',
            'Quốc hội tiếp tục xóa bỏ đặc quyền phong kiến và công bố bản tuyên ngôn nhân quyền.',
            'Tài sản của Giáo hội bị tịch thu và bán đi để trả một phần nợ quốc gia.',
        ],
        // revolution end
        [
            'Chiến tranh với Áo và Phổ khiến không khí chính trị trở nên bạo lực hơn nhiều.',
            'Trong thời kỳ Khủng bố, Ủy ban Cứu quốc đã đưa hàng nghìn người bị tình nghi lên máy chém.',
            'Chính Robespierre cũng bị bắt và hành quyết vào mùa hè năm 1794.',
            'Năm năm sau, viên tướng trẻ Napoléon Bonaparte đảo chính và nắm lấy chính quyền.',
        ],
        // packets
        [
            'Mạng máy tính cho phép các máy trao đổi dữ liệu theo những quy tắc chung gọi là giao thức.',
            'Thông tin được cắt thành các gói tin, mỗi gói đều mang địa chỉ nơi đến.',
            'Bộ định tuyến đọc địa chỉ đó và chuyển tiếp từng gói đến gần đích hơn một chặng.',
            'Hai gói tin của cùng một tệp có thể đi theo những con đường rất khác nhau.',
        ],
        // protocols
        [
            'Giao thức TCP đánh số các gói tin và yêu cầu gửi lại gói nào bị mất.',
            'Cuộc gọi video thường chọn giao thức đơn giản hơn, vì gói đến trễ thì không còn ích gì.',
            'Trước khi kết nối, trình duyệt hỏi hệ thống tên miền để đổi tên trang web thành địa chỉ số.',
        ],
        // security
        [
            'Câu trả lời được lưu lại một thời gian để khỏi phải hỏi đi hỏi lại.',
            'Tường lửa kiểm tra lưu lượng đi vào và chặn các kết nối trái quy tắc.',
            'Mã hóa làm xáo trộn nội dung để kẻ nghe lén trên wifi công cộng không đọc được.',
            'Chứng chỉ số do tổ chức tin cậy ký xác nhận trang web đúng là chủ thể mà nó tự xưng.',
        ],
        // evaporation
        [
            'Nước di chuyển không ngừng giữa đại dương, bầu trời và đất liền, gọi là vòng tuần hoàn nước.',
            'Ánh nắng làm ấm mặt biển và biến một phần nước thành hơi mà mắt không nhìn thấy.',
            'Khi không khí ẩm bay lên cao, nó lạnh đi và hơi nước ngưng tụ thành những giọt tạo nên mây.',
            'Cây cối góp thêm hơi ẩm bằng cách thoát nước qua các khí khổng trên lá.',
        ],
        // groundwater
        [
            'Khi các giọt nước quá nặng, chúng rơi xuống thành mưa, hoặc thành tuyết ở nơi băng giá.',
            'Một phần nước chảy tràn trên mặt đất vào suối và sông rồi trở về biển.',
            'Phần khác ngấm vào đất và từ từ lấp đầy các tầng đá và sỏi dưới lòng đất.',
            'Các tầng chứa nước này cấp nước cho giếng và mạch, có khi hàng nghìn năm sau cơn mưa.',
        ],
        // ice and floods
        [
            'Sông băng giữ một phần lớn nước ngọt của hành tinh dưới dạng băng.',
            'Khi con người bơm nước ngầm nhanh hơn tốc độ bổ sung, mặt đất phía trên có thể bị lún.',
            'Bê tông hóa các vùng đất ngập nước làm lũ lụt nặng hơn vì mưa không còn chỗ thấm.',
        ],
    ],
    [
        'Bộ phận nào của tế bào giải phóng năng lượng?',
        'Cái gì đọc ARN thông tin để tổng hợp prôtêin?',
        'Vật chất di truyền của tế bào được cất giữ ở đâu?',
        'Vì sao cách mạng nổ ra ở Pháp?',
        'Tài sản của nhà thờ bị xử lý thế nào?',
        'Vị tướng nào làm đảo chính để lên cầm quyền?',
        'Dữ liệu được chia nhỏ và ghi địa chỉ ra sao khi gửi đi?',
        'Trình duyệt làm sao biết địa chỉ số của một tên trang web?',
        'Làm sao biết một trang web đúng là của chủ nó?',
        'Mây hình thành từ nước biển như thế nào?',
        'Nước trong giếng từ đâu mà có?',
        'Vì sao bê tông hóa vùng ngập nước làm lũ nặng hơn?',
    ]
);

export const SAMPLES: Sample[] = [english, vietnamese];
