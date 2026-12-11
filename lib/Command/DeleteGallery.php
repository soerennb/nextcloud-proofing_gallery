<?php

declare(strict_types=1);

namespace OCA\ProofingGallery\Command;

use OCA\ProofingGallery\Db\GalleryMapper;
use OCA\ProofingGallery\Service\GalleryService;
use OCA\ProofingGallery\Service\PrivacyService;
use OCP\AppFramework\Db\DoesNotExistException;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputArgument;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;

/**
 * occ proofing_gallery:gallery:delete — permanent deletion of galleries by a server
 * administrator. Without --force it only reports what would happen and changes nothing.
 */
final class DeleteGallery extends Command {
	public function __construct(
		private GalleryMapper $galleries,
		private GalleryService $galleryService,
		private PrivacyService $privacy,
	) {
		parent::__construct();
	}

	protected function configure(): void {
		$this->setName('proofing_gallery:gallery:delete')
			->setDescription('Delete archived galleries permanently, after the 30-day grace period or now')
			->addArgument('gallery-id', InputArgument::REQUIRED | InputArgument::IS_ARRAY, 'IDs of the galleries to delete')
			->addOption('now', null, InputOption::VALUE_NONE, 'Delete now instead of after the 30-day grace period; cannot be cancelled')
			->addOption('with-folder', null, InputOption::VALUE_NONE, 'Also move each source folder to its owner\'s Nextcloud trash where that is allowed')
			->addOption('archive', null, InputOption::VALUE_NONE, 'Archive galleries that are not archived yet; their public links stop working')
			->addOption('force', 'f', InputOption::VALUE_NONE, 'Delete; without this option the command only reports what would happen');
	}

	protected function execute(InputInterface $input, OutputInterface $output): int {
		$now = (bool)$input->getOption('now');
		$withFolder = (bool)$input->getOption('with-folder');
		$archive = (bool)$input->getOption('archive');
		$force = (bool)$input->getOption('force');
		/** @var list<string> $ids */
		$ids = (array)$input->getArgument('gallery-id');
		$failed = 0;

		foreach ($ids as $rawId) {
			if (!ctype_digit($rawId)) {
				$output->writeln("<error>{$rawId}: not a gallery ID</error>");
				$failed++;
				continue;
			}
			$id = (int)$rawId;
			try {
				$gallery = $this->galleries->find($id);
			} catch (DoesNotExistException) {
				$output->writeln("<error>{$id}: gallery not found</error>");
				$failed++;
				continue;
			}
			$label = sprintf('%d "%s" (owner %s)', $id, $gallery->getTitle(), $gallery->getOwnerUid());
			$preview = $this->privacy->preview($gallery);
			$source = $preview['source'];
			$folder = !$withFolder ? 'source folder kept'
				: ($source['available'] ? 'source folder to trash: ' . $source['path'] : 'source folder kept (' . (string)$source['reason'] . ')');

			if ($gallery->getStatus() !== 'archived' && !$archive) {
				$output->writeln("<error>{$label}: not archived; archive it in the Studio or pass --archive</error>");
				$failed++;
				continue;
			}
			if ($preview['activeRequest'] !== null) {
				$output->writeln("<error>{$label}: a deletion is already scheduled</error>");
				$failed++;
				continue;
			}
			if (!$force) {
				$output->writeln(sprintf('Would delete %s %s: %d app records; %s', $label, $now ? 'now' : 'in 30 days', (int)$preview['totalAppRows'], $folder));
				continue;
			}

			try {
				if ($gallery->getStatus() !== 'archived') $gallery = $this->galleryService->archive($gallery->getOwnerUid(), $id);
				$request = $this->privacy->scheduleForAdministrator($gallery, $now, $withFolder && $source['available']);
			} catch (\Throwable $exception) {
				$output->writeln("<error>{$label}: {$exception->getMessage()}</error>");
				$failed++;
				continue;
			}
			$output->writeln($request['status'] === 'completed'
				? "Deleted {$label}; {$folder}"
				: sprintf('Scheduled deletion of %s for %s; %s', $label, date('Y-m-d H:i', (int)$request['executeAfter']), $folder));
		}

		if (!$force && $failed < count($ids)) $output->writeln('Nothing was changed. Run again with --force to delete.');
		return $failed === 0 ? self::SUCCESS : self::FAILURE;
	}
}
